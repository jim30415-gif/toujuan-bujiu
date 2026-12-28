import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  CloudUpload,
  Copy,
  LocateFixed,
  Minus,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import CloudSyncWidget, { type CloudSyncWidgetProps } from '../components/CloudSyncWidget';
import { RoomIconGlyph } from '../components/NodesIcons';
import {
  APP_COPY,
  MAX_SUBJECT_ISLANDS,
  resolveSubjectBlobColorKey,
  resolveSubjectBlobSizeKey,
  ROOM_ICON_KEYS,
  SUBJECT_BLOB_COLOR_ORDER,
  SUBJECT_BLOB_PALETTE,
  SUBJECT_BLOB_SIZES,
} from '../data/mockData';
import type {
  AuthActionResult,
  CloudConfigPatch,
  CloudSyncState,
  CollaboratorPresence,
  RoomIconKey,
  StudyGroup,
  SubjectBlobColorKey,
  SubjectBlobSizeKey,
  SubjectIsland,
} from '../types';

export interface GroupIslandsPageProps {
  readonly group: StudyGroup;
  readonly groups?: readonly StudyGroup[];
  readonly cloud: CloudSyncState;
  readonly onlineMembers?: readonly CollaboratorPresence[];
  readonly autoConnectingToCollab?: boolean;
  readonly darkMode: boolean;
  readonly onBackToLanding: () => void;
  readonly onAddSubject: (
    groupId: string,
    name: string,
    preferredVariant?: number,
    options?: {
      readonly blobColor?: SubjectBlobColorKey;
      readonly blobSize?: SubjectBlobSizeKey;
      readonly position?: { readonly x: number; readonly y: number };
    },
  ) => SubjectIsland | null;
  readonly onUpdateSubjectMeta: (
    groupId: string,
    subjectId: string,
    patch: {
      readonly name?: string;
      readonly blobColor?: SubjectBlobColorKey;
      readonly blobSize?: SubjectBlobSizeKey;
    },
  ) => void;
  readonly onDeleteSubject: (groupId: string, subjectId: string) => SubjectIsland | null;
  readonly onRestoreSubject: (groupId: string, subject: SubjectIsland) => void;
  readonly onUpdateGroupMeta: (
    groupId: string,
    patch: {
      readonly name?: string;
      readonly iconKey?: RoomIconKey;
      readonly themeColor?: string;
    },
  ) => void;
  readonly onDeleteGroup: (groupId: string) => void;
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

interface BlobPhysics {
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  maxR: number;
  retargetTimer: number;
  morphTime: number;
  phases: number[];
  freqs: number[];
  hoverDamp: number;
  scale: number;
  scaleVel: number;
  hovered: boolean;
  dragging: boolean;
  dragX: number;
  dragY: number;
  dragVx: number;
  dragVy: number;
  prevDragX: number;
  prevDragY: number;
}

interface BoardCamera {
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
}

const NUM_POINTS = 10;
const VIEWBOX_SIZE = 260;
const VB_CENTER = 130;
const VB_BASE_R = 96;
const MIN_ZOOM = 0.55;
const MAX_ZOOM = 2.0;

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(z.toFixed(2))));
}

function pickGentleTarget(maxR: number): { x: number; y: number } {
  const angle = Math.random() * Math.PI * 2;
  const dist = maxR * (0.4 + Math.random() * 0.6);
  return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist };
}

function buildClosedCatmullRomPath(pts: readonly { x: number; y: number }[]): string {
  const n = pts.length;
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return `${d} Z`;
}

function computeBlobPath(phys: BlobPhysics): string {
  const vx = phys.dragging ? phys.dragVx : phys.vx;
  const vy = phys.dragging ? phys.dragVy : phys.vy;
  const speed = Math.hypot(vx, vy);
  const moveAngle = speed > 0.4 ? Math.atan2(vy, vx) : 0;
  const stretch = Math.min(0.06, speed * (phys.dragging ? 0.00022 : 0.0018));

  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < NUM_POINTS; i += 1) {
    const theta = (i / NUM_POINTS) * Math.PI * 2;
    const freq = phys.freqs[i];
    const phase = phys.phases[i];
    const wave1 = Math.sin(theta * 2 + phys.morphTime * freq + phase) * 0.048;
    const wave2 = Math.cos(theta * 3 - phys.morphTime * (freq * 0.72) + phase * 1.3) * 0.032;
    const dirElongation = Math.cos((theta - moveAngle) * 2) * stretch;
    const mod = (wave1 + wave2) * phys.hoverDamp + dirElongation;
    const r = VB_BASE_R * (1 + Math.max(-0.09, Math.min(0.09, mod)));
    pts.push({
      x: VB_CENTER + Math.cos(theta) * r,
      y: VB_CENTER + Math.sin(theta) * r,
    });
  }
  return buildClosedCatmullRomPath(pts);
}

function getBlobDiameter(subject: SubjectIsland): number {
  const sizeKey = resolveSubjectBlobSizeKey(subject);
  return SUBJECT_BLOB_SIZES[sizeKey].diameter;
}

function getBlobBoxSize(diameter: number): number {
  return Math.round(diameter * (VIEWBOX_SIZE / (VB_BASE_R * 2)));
}

export const GroupIslandsPage: React.FC<GroupIslandsPageProps> = ({
  group,
  groups,
  cloud,
  onlineMembers = [],
  autoConnectingToCollab = false,
  darkMode,
  onBackToLanding,
  onAddSubject,
  onUpdateSubjectMeta,
  onDeleteSubject,
  onRestoreSubject,
  onUpdateGroupMeta,
  onDeleteGroup,
  onUpdateIslandLayout,
  onEnterSubject,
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

  // Camera zoom & pan state (lightweight bottom-left pill + wheel/pinch/drag pan)
  const [camera, setCamera] = useState<BoardCamera>({ zoom: 1, panX: 0, panY: 0 });
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const [isPanning, setIsPanning] = useState(false);

  // Subject Add/Edit Modal
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [subjectNameDraft, setSubjectNameDraft] = useState('');
  const [selectedColor, setSelectedColor] = useState<SubjectBlobColorKey>('sage');
  const [selectedSize, setSelectedSize] = useState<SubjectBlobSizeKey>('medium');
  const subjectNameInputRef = useRef<HTMLInputElement>(null);

  // Room Settings Modal (with Delete Group danger button)
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [roomNameDraft, setRoomNameDraft] = useState(group.name);
  const [roomIconDraft, setRoomIconDraft] = useState<RoomIconKey>(group.iconKey ?? 'nodes');
  const [confirmDeleteRoom, setConfirmDeleteRoom] = useState(false);
  const roomNameInputRef = useRef<HTMLInputElement>(null);

  // Fading out blob ID during delete animation
  const [fadingOutId, setFadingOutId] = useState<string | null>(null);
  const [touchFocusedId, setTouchFocusedId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [publishingRoom, setPublishingRoom] = useState(false);

  // Bottom-left Toast with 5-second Undo Delete support
  const [toastState, setToastState] = useState<{
    readonly text: string;
    readonly undoSubject?: SubjectIsland | null;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  // Stage & physics refs
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const blobElRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const blobPathRefs = useRef<Map<string, SVGPathElement>>(new Map());
  const physicsMapRef = useRef<Map<string, BlobPhysics>>(new Map());
  const subjectsRef = useRef(group.subjects);
  subjectsRef.current = group.subjects;

  // Board pan & pinch tracking
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originPanX: number;
    originPanY: number;
  } | null>(null);
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    startMidX: number;
    startMidY: number;
    originPanX: number;
    originPanY: number;
  } | null>(null);

  // Per-blob drag tracking
  const blobDragRef = useRef<{
    subjectId: string;
    pointerId: number;
    startPtrX: number;
    startPtrY: number;
    startCenterX: number;
    startCenterY: number;
    moved: boolean;
  } | null>(null);

  const showToast = useCallback((text: string, undoSubject: SubjectIsland | null = null) => {
    setToastState({ text, undoSubject });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastState(null);
      toastTimerRef.current = null;
    }, undoSubject ? 5000 : 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const getStageSize = useCallback((): { w: number; h: number } => {
    const rect = viewportRef.current?.getBoundingClientRect();
    const w = rect && rect.width > 120 ? rect.width : window.innerWidth || 1024;
    const h = rect && rect.height > 120 ? rect.height : window.innerHeight || 720;
    return { w, h };
  }, []);

  const clampAnchorPx = useCallback(
    (pxX: number, pxY: number, diameter: number): { x: number; y: number } => {
      const { w, h } = getStageSize();
      const r = diameter * 0.5;
      const marginX = Math.min(w * 0.42, Math.max(r + 28, 72));
      const marginTop = Math.min(h * 0.42, Math.max(r + 74, 96));
      const marginBottom = Math.min(h * 0.42, Math.max(r + 84, 108));
      const cx = Math.min(Math.max(pxX, marginX), w - marginX);
      const cy = Math.min(Math.max(pxY, marginTop), h - marginBottom);
      return {
        x: Math.max(6, Math.min(94, (cx / w) * 100)),
        y: Math.max(12, Math.min(88, (cy / h) * 100)),
      };
    },
    [getStageSize],
  );

  const ensurePhysics = useCallback((subId: string, isNew = false): BlobPhysics => {
    const map = physicsMapRef.current;
    let phys = map.get(subId);
    if (!phys) {
      const maxR = 22 + Math.random() * 14;
      const target = pickGentleTarget(maxR);
      phys = {
        ox: 0,
        oy: 0,
        vx: 0,
        vy: 0,
        tx: target.x,
        ty: target.y,
        maxR,
        retargetTimer: 3.5 + Math.random() * 3.0,
        morphTime: Math.random() * 30,
        phases: Array.from({ length: NUM_POINTS }, () => Math.random() * Math.PI * 2),
        freqs: Array.from({ length: NUM_POINTS }, () => 0.45 + Math.random() * 0.5),
        hoverDamp: 1,
        scale: isNew ? 0.55 : 1,
        scaleVel: 0,
        hovered: false,
        dragging: false,
        dragX: 0,
        dragY: 0,
        dragVx: 0,
        dragVy: 0,
        prevDragX: 0,
        prevDragY: 0,
      };
      map.set(subId, phys);
    }
    return phys;
  }, []);

  // Prune physics state for deleted subjects
  useEffect(() => {
    const activeIds = new Set(group.subjects.map((s) => s.id));
    for (const id of Array.from(physicsMapRef.current.keys())) {
      if (!activeIds.has(id)) {
        physicsMapRef.current.delete(id);
      }
    }
  }, [group.subjects]);

  // 60fps Organic Physics Loop (gentle wandering + repulsion + harmonic Catmull-Rom morphing)
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const { w, h } = getStageSize();
      const list = subjectsRef.current;

      // Pairwise gentle repulsion so blobs never pile up
      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          const a = list[i];
          const b = list[j];
          const pa = ensurePhysics(a.id);
          const pb = ensurePhysics(b.id);

          const ax = pa.dragging ? pa.dragX : (a.position.x / 100) * w + pa.ox;
          const ay = pa.dragging ? pa.dragY : (a.position.y / 100) * h + pa.oy;
          const bx = pb.dragging ? pb.dragX : (b.position.x / 100) * w + pb.ox;
          const by = pb.dragging ? pb.dragY : (b.position.y / 100) * h + pb.oy;

          let dx = bx - ax;
          let dy = by - ay;
          let dist = Math.hypot(dx, dy);
          const minDist = (getBlobDiameter(a) + getBlobDiameter(b)) * 0.5 + 22;

          if (dist < minDist) {
            if (dist < 0.01) {
              dx = 1;
              dy = 0.3;
              dist = Math.hypot(dx, dy);
            }
            const overlap = minDist - dist;
            const nx = dx / dist;
            const ny = dy / dist;
            const push = overlap * 1.4 * dt;

            if (!pa.dragging && !pa.hovered) {
              pa.vx -= nx * push * 18;
              pa.vy -= ny * push * 18;
            }
            if (!pb.dragging && !pb.hovered) {
              pb.vx += nx * push * 18;
              pb.vy += ny * push * 18;
            }
          }
        }
      }

      for (const sub of list) {
        const el = blobElRefs.current.get(sub.id);
        const pathEl = blobPathRefs.current.get(sub.id);
        if (!el || !pathEl) continue;

        const phys = ensurePhysics(sub.id);
        const boxSize = getBlobBoxSize(getBlobDiameter(sub));
        const targetHoverDamp = phys.hovered && !phys.dragging ? 0.42 : 1.0;
        phys.hoverDamp += (targetHoverDamp - phys.hoverDamp) * Math.min(1, dt * 4.5);

        let cx: number;
        let cy: number;

        if (phys.dragging) {
          const instVx = (phys.dragX - phys.prevDragX) / dt;
          const instVy = (phys.dragY - phys.prevDragY) / dt;
          phys.dragVx += (instVx - phys.dragVx) * Math.min(1, dt * 12);
          phys.dragVy += (instVy - phys.dragVy) * Math.min(1, dt * 12);
          phys.prevDragX = phys.dragX;
          phys.prevDragY = phys.dragY;
          if (!reduceMotion) {
            phys.morphTime += dt * 0.85 + Math.hypot(phys.dragVx, phys.dragVy) * dt * 0.0022;
          }
          cx = phys.dragX;
          cy = phys.dragY;
        } else if (reduceMotion) {
          cx = (sub.position.x / 100) * w;
          cy = (sub.position.y / 100) * h;
        } else if (phys.hovered) {
          // Gently brake positional drift to a smooth halt while hovered so Edit/Delete buttons stay steady
          const brake = Math.exp(-dt * 14);
          phys.vx *= brake;
          phys.vy *= brake;
          if (Math.abs(phys.vx) < 0.25) phys.vx = 0;
          if (Math.abs(phys.vy) < 0.25) phys.vy = 0;
          phys.ox += phys.vx * dt;
          phys.oy += phys.vy * dt;
          phys.morphTime += dt * 0.28;

          cx = (sub.position.x / 100) * w + phys.ox;
          cy = (sub.position.y / 100) * h + phys.oy;
        } else {
          phys.retargetTimer -= dt;
          if (phys.retargetTimer <= 0) {
            const t = pickGentleTarget(phys.maxR);
            phys.tx = t.x;
            phys.ty = t.y;
            phys.retargetTimer = 3.5 + Math.random() * 3.0;
          }

          const stiffness = 1.75;
          const damping = 2.3;
          const axForce = (phys.tx - phys.ox) * stiffness - phys.vx * damping;
          const ayForce = (phys.ty - phys.oy) * stiffness - phys.vy * damping;

          phys.vx += axForce * dt;
          phys.vy += ayForce * dt;
          phys.ox += phys.vx * dt;
          phys.oy += phys.vy * dt;

          const distFromAnchor = Math.hypot(phys.ox, phys.oy);
          if (distFromAnchor > phys.maxR * 1.18) {
            const s = (phys.maxR * 1.18) / distFromAnchor;
            phys.ox *= s;
            phys.oy *= s;
          }

          phys.morphTime += dt * 0.85 + Math.hypot(phys.vx, phys.vy) * dt * 0.022;

          cx = (sub.position.x / 100) * w + phys.ox;
          cy = (sub.position.y / 100) * h + phys.oy;
        }

        const targetScale = phys.dragging ? 1.05 : phys.hovered ? 1.04 : 1.0;
        if (Math.abs(targetScale - phys.scale) < 0.0008 && Math.abs(phys.scaleVel) < 0.005) {
          phys.scale = targetScale;
          phys.scaleVel = 0;
        } else {
          const scaleAcc = (targetScale - phys.scale) * 120 - phys.scaleVel * 15;
          phys.scaleVel += scaleAcc * dt;
          phys.scale += phys.scaleVel * dt;
        }

        pathEl.setAttribute('d', computeBlobPath(phys));
        const tx = cx - boxSize * 0.5;
        const ty = cy - boxSize * 0.5;
        const nextTransform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${phys.scale.toFixed(3)})`;
        if (el.dataset.lastTransform !== nextTransform) {
          el.dataset.lastTransform = nextTransform;
          el.style.transform = nextTransform;
        }
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [ensurePhysics, getStageSize, reduceMotion]);

  // Wheel zoom on the board
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return undefined;
    const handleWheel = (e: WheelEvent) => {
      if (subjectModalOpen || roomModalOpen) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - (rect.left + rect.width * 0.5);
      const cursorY = e.clientY - (rect.top + rect.height * 0.5);
      const factor = e.deltaY < 0 ? 1.09 : 0.92;
      setCamera((prev) => {
        const nextZoom = clampZoom(prev.zoom * factor);
        if (nextZoom === prev.zoom) return prev;
        const ratio = nextZoom / prev.zoom;
        return {
          zoom: nextZoom,
          panX: cursorX - (cursorX - prev.panX) * ratio,
          panY: cursorY - (cursorY - prev.panY) * ratio,
        };
      });
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [subjectModalOpen, roomModalOpen]);

  // Escape closes modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSubjectModalOpen(false);
        setRoomModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Empty board pan & 2-finger pinch zoom
  const handleBoardPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-subject-blob="true"], [data-board-control="true"]')) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    setTouchFocusedId(null);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      panDragRef.current = null;
      setIsPanning(false);
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchRef.current = {
        startDist: Math.max(20, dist),
        startZoom: cameraRef.current.zoom,
        startMidX: (pts[0].x + pts[1].x) * 0.5,
        startMidY: (pts[0].y + pts[1].y) * 0.5,
        originPanX: cameraRef.current.panX,
        originPanY: cameraRef.current.panY,
      };
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    panDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originPanX: cameraRef.current.panX,
      originPanY: cameraRef.current.panY,
    };
    setIsPanning(true);
  }, []);

  const handleBoardPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pinchRef.current && activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      const nextZoom = clampZoom(pinchRef.current.startZoom * (dist / pinchRef.current.startDist));
      setCamera({
        zoom: nextZoom,
        panX: pinchRef.current.originPanX + (midX - pinchRef.current.startMidX),
        panY: pinchRef.current.originPanY + (midY - pinchRef.current.startMidY),
      });
      return;
    }

    const pan = panDragRef.current;
    if (!pan || pan.pointerId !== e.pointerId) return;
    setCamera((prev) => ({
      ...prev,
      panX: pan.originPanX + (e.clientX - pan.startX),
      panY: pan.originPanY + (e.clientY - pan.startY),
    }));
  }, []);

  const handleBoardPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) pinchRef.current = null;
    if (panDragRef.current?.pointerId === e.pointerId) {
      panDragRef.current = null;
      setIsPanning(false);
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }, []);

  // Individual Subject Blob direct drag & direct click-to-enter
  const handleBlobPointerDown = useCallback(
    (subject: SubjectIsland, e: React.PointerEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-blob-action="true"]')) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      e.stopPropagation();
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);

      const { w, h } = getStageSize();
      const phys = ensurePhysics(subject.id);
      const startCenterX = (subject.position.x / 100) * w + phys.ox;
      const startCenterY = (subject.position.y / 100) * h + phys.oy;

      phys.dragging = true;
      phys.dragX = startCenterX;
      phys.dragY = startCenterY;
      phys.prevDragX = startCenterX;
      phys.prevDragY = startCenterY;
      phys.dragVx = 0;
      phys.dragVy = 0;

      blobDragRef.current = {
        subjectId: subject.id,
        pointerId: e.pointerId,
        startPtrX: e.clientX,
        startPtrY: e.clientY,
        startCenterX,
        startCenterY,
        moved: false,
      };
    },
    [ensurePhysics, getStageSize],
  );

  const handleBlobPointerMove = useCallback(
    (subject: SubjectIsland, e: React.PointerEvent<HTMLDivElement>) => {
      const drag = blobDragRef.current;
      if (!drag || drag.subjectId !== subject.id || drag.pointerId !== e.pointerId) return;
      e.stopPropagation();

      const dxScreen = e.clientX - drag.startPtrX;
      const dyScreen = e.clientY - drag.startPtrY;
      if (Math.hypot(dxScreen, dyScreen) >= 6) {
        drag.moved = true;
      }

      const safeZoom = Math.max(0.3, cameraRef.current.zoom);
      const { w, h } = getStageSize();
      const clampedPct = clampAnchorPx(
        drag.startCenterX + dxScreen / safeZoom,
        drag.startCenterY + dyScreen / safeZoom,
        getBlobDiameter(subject),
      );
      const phys = ensurePhysics(subject.id);
      phys.dragX = (clampedPct.x / 100) * w;
      phys.dragY = (clampedPct.y / 100) * h;
    },
    [clampAnchorPx, ensurePhysics, getStageSize],
  );

  const handleBlobPointerUp = useCallback(
    (subject: SubjectIsland, e: React.PointerEvent<HTMLDivElement>) => {
      const drag = blobDragRef.current;
      if (!drag || drag.subjectId !== subject.id || drag.pointerId !== e.pointerId) return;
      e.stopPropagation();
      blobDragRef.current = null;

      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      const phys = ensurePhysics(subject.id);
      phys.dragging = false;

      if (drag.moved) {
        const clampedPct = clampAnchorPx(phys.dragX, phys.dragY, getBlobDiameter(subject));
        phys.ox = 0;
        phys.oy = 0;
        phys.vx = Math.max(-24, Math.min(24, phys.dragVx * 0.08));
        phys.vy = Math.max(-24, Math.min(24, phys.dragVy * 0.08));
        onUpdateIslandLayout?.(group.id, subject.id, { position: clampedPct });
      } else {
        // Direct click enters Mind-Map Whiteboard immediately (no extra confirm modal)
        onEnterSubject(subject, e.clientX, e.clientY);
      }
    },
    [clampAnchorPx, ensurePhysics, group.id, onEnterSubject, onUpdateIslandLayout],
  );

  const isCollabSignedIn = Boolean(
    cloud.user && (cloud.mode === 'supabase' || cloud.mode === 'backend'),
  );
  const isRoomSyncedToCollab =
    cloud.mode === 'backend'
      ? group.syncOrigin === 'backend'
      : group.syncOrigin === 'supabase';
  const canQuickPublishRoom =
    isCollabSignedIn && !isRoomSyncedToCollab && Boolean(onUploadToCollab);

  const handleQuickPublishRoom = useCallback(async () => {
    if (!onUploadToCollab || publishingRoom) return;
    setPublishingRoom(true);
    showToast(`正在將「${group.name}」上傳至共編⋯`);
    try {
      const res = await onUploadToCollab({ groupIds: [group.id] });
      if (!res.ok) {
        showToast(res.error || '上傳至共編失敗，請稍後再試');
        return;
      }
      const summary = res.groups?.[0];
      if (summary && summary.originalId !== summary.id) {
        onActiveGroupRemapped?.(summary.originalId, summary.id);
      }
      const finalCode = summary?.code || group.code;
      showToast(
        summary?.codeChanged
          ? `已上傳至共編！已自動配發新房間碼 #${finalCode}`
          : `已上傳至共編（#${finalCode}），夥伴可直接加入！`,
      );
    } finally {
      setPublishingRoom(false);
    }
  }, [
    group.code,
    group.id,
    group.name,
    onActiveGroupRemapped,
    onUploadToCollab,
    publishingRoom,
    showToast,
  ]);

  // Copy room code
  const handleCopyCode = useCallback(async () => {
    if (!group.code) return;
    try {
      await navigator.clipboard.writeText(group.code);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = group.code;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedCode(true);
    if (!isRoomSyncedToCollab) {
      showToast(
        isCollabSignedIn
          ? `已複製 #${group.code}（點上方「上傳至共編」後夥伴即可加入）`
          : `已複製 #${group.code}（目前僅存個人空間，登入共編並上傳後夥伴即可加入）`,
      );
    } else {
      showToast(`已複製房間碼：#${group.code}`);
    }
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedCode(false);
      copyTimerRef.current = null;
    }, 1800);
  }, [group.code, isCollabSignedIn, isRoomSyncedToCollab, showToast]);

  // Find non-overlapping open spot when creating a new subject blob
  const findOpenPositionPct = useCallback(
    (diameter: number): { x: number; y: number } => {
      const { w, h } = getStageSize();
      let best = { x: 50, y: 50 };
      let bestScore = -Infinity;
      for (let i = 0; i < 36; i += 1) {
        const rx = 0.22 + Math.random() * 0.56;
        const ry = 0.22 + Math.random() * 0.56;
        const clamped = clampAnchorPx(rx * w, ry * h, diameter);
        const px = (clamped.x / 100) * w;
        const py = (clamped.y / 100) * h;
        let minDist = Infinity;
        for (const s of group.subjects) {
          const d =
            Math.hypot(px - (s.position.x / 100) * w, py - (s.position.y / 100) * h) -
            (diameter + getBlobDiameter(s)) * 0.5;
          if (d < minDist) minDist = d;
        }
        if (minDist > bestScore) {
          bestScore = minDist;
          best = clamped;
        }
      }
      return best;
    },
    [clampAnchorPx, getStageSize, group.subjects],
  );

  // Open Add / Edit Subject Modal
  const handleOpenSubjectModal = useCallback(
    (subjectToEdit: SubjectIsland | null = null) => {
      if (subjectToEdit) {
        setEditingSubjectId(subjectToEdit.id);
        setSubjectNameDraft(subjectToEdit.name);
        setSelectedColor(resolveSubjectBlobColorKey(subjectToEdit));
        setSelectedSize(resolveSubjectBlobSizeKey(subjectToEdit));
      } else {
        if (group.subjects.length >= MAX_SUBJECT_ISLANDS) {
          showToast(APP_COPY.islandScene.maxReachedNotice);
          return;
        }
        setEditingSubjectId(null);
        setSubjectNameDraft('');
        const nextColorKey =
          SUBJECT_BLOB_COLOR_ORDER[group.subjects.length % SUBJECT_BLOB_COLOR_ORDER.length];
        setSelectedColor(nextColorKey);
        setSelectedSize('medium');
      }
      setSubjectModalOpen(true);
      window.setTimeout(() => subjectNameInputRef.current?.focus(), 80);
    },
    [group.subjects.length, showToast],
  );

  const handleSubjectFormSubmit = useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const trimmed = subjectNameDraft.trim();
      if (!trimmed) return;

      if (editingSubjectId) {
        onUpdateSubjectMeta(group.id, editingSubjectId, {
          name: trimmed,
          blobColor: selectedColor,
          blobSize: selectedSize,
        });
        showToast(`已更新「${trimmed}」`);
      } else {
        const diam = SUBJECT_BLOB_SIZES[selectedSize].diameter;
        const pos = findOpenPositionPct(diam);
        const colorIdx = SUBJECT_BLOB_COLOR_ORDER.indexOf(selectedColor);
        const created = onAddSubject(group.id, trimmed, colorIdx, {
          blobColor: selectedColor,
          blobSize: selectedSize,
          position: pos,
        });
        if (created) {
          ensurePhysics(created.id, true);
          showToast(`已添加「${trimmed}」`);
        }
      }
      setSubjectModalOpen(false);
    },
    [
      subjectNameDraft,
      editingSubjectId,
      group.id,
      selectedColor,
      selectedSize,
      onUpdateSubjectMeta,
      findOpenPositionPct,
      onAddSubject,
      ensurePhysics,
      showToast,
    ],
  );

  const handleDeleteSubjectBlob = useCallback(
    (subject: SubjectIsland, e: React.MouseEvent) => {
      e.stopPropagation();
      setFadingOutId(subject.id);
      window.setTimeout(() => {
        const removed = onDeleteSubject(group.id, subject.id);
        setFadingOutId(null);
        if (removed) {
          showToast(`已刪除「${removed.name}」`, removed);
        }
      }, 210);
    },
    [group.id, onDeleteSubject, showToast],
  );

  const handleUndoDeleteSubject = useCallback(() => {
    const undoSub = toastState?.undoSubject;
    if (!undoSub) return;
    onRestoreSubject(group.id, undoSub);
    ensurePhysics(undoSub.id, true);
    showToast(`已復原「${undoSub.name}」`);
  }, [toastState, onRestoreSubject, group.id, ensurePhysics, showToast]);

  // Open Room Settings Modal
  const handleOpenRoomModal = useCallback(() => {
    setRoomNameDraft(group.name);
    setRoomIconDraft(group.iconKey ?? 'nodes');
    setConfirmDeleteRoom(false);
    setRoomModalOpen(true);
    window.setTimeout(() => roomNameInputRef.current?.focus(), 80);
  }, [group.iconKey, group.name]);

  const handleRoomFormSubmit = useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const trimmed = roomNameDraft.trim();
      if (!trimmed) return;
      onUpdateGroupMeta(group.id, {
        name: trimmed,
        iconKey: roomIconDraft,
      });
      setRoomModalOpen(false);
      showToast(`已更新房間為「${trimmed}」`);
    },
    [roomNameDraft, roomIconDraft, group.id, onUpdateGroupMeta, showToast],
  );

  const handleConfirmDeleteGroup = useCallback(() => {
    setRoomModalOpen(false);
    onDeleteGroup(group.id);
  }, [group.id, onDeleteGroup]);

  const stepCameraZoom = useCallback((delta: number) => {
    setCamera((prev) => ({ ...prev, zoom: clampZoom(prev.zoom + delta) }));
  }, []);

  const resetCamera = useCallback(() => {
    setCamera({ zoom: 1, panX: 0, panY: 0 });
  }, []);

  const selectedPaletteInfo = SUBJECT_BLOB_PALETTE[selectedColor];

  return (
    <div className="relative w-full h-full overflow-hidden bg-paper dark:bg-night-ink text-ink dark:text-ink-paper-light select-none">
      {/* Layer 0: Warm Paper / Warm Charcoal Dot-Grid Whiteboard */}
      <div className="fixed inset-0 bg-paper dark:bg-night-ink pointer-events-none" />
      <div className="fixed inset-0 nodes-dot-grid pointer-events-none" />

      {/* Layer 1: Zoomable & Pannable Full-Screen Subject Blobs Whiteboard */}
      <main
        ref={viewportRef}
        aria-label="科目白板"
        onPointerDown={handleBoardPointerDown}
        onPointerMove={handleBoardPointerMove}
        onPointerUp={handleBoardPointerUp}
        onPointerCancel={handleBoardPointerUp}
        style={{ touchAction: 'none' }}
        className={`fixed inset-0 z-10 overflow-hidden ${
          isPanning ? 'cursor-grabbing' : 'cursor-default'
        }`}
      >
        {group.subjects.length === 0 ? (
          <div className="w-full h-full flex flex-col items-center justify-center px-6 text-center pointer-events-auto">
            <div className="w-24 h-24 rounded-full bg-sageFill dark:bg-sageStroke/20 flex items-center justify-center mb-4 shadow-nodes-pill text-sageStroke dark:text-highlight-celadon">
              <RoomIconGlyph iconKey={group.iconKey ?? 'nodes'} className="w-9 h-9" />
            </div>
            <p className="text-base font-semibold text-ink dark:text-ink-paper-light">
              尚無科目白板
            </p>
            <p className="mt-1.5 text-sm text-muted dark:text-ink-mist max-w-sm">
              {APP_COPY.islandScene.emptyIslandsPrompt}
            </p>
            <button
              type="button"
              onClick={() => handleOpenSubjectModal(null)}
              className="nodes-primary-pill mt-5 h-11 px-5 rounded-full inline-flex items-center gap-2 text-sm font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.2]" />
              <span>添加第一個科目</span>
            </button>
          </div>
        ) : (
          <div
            ref={stageRef}
            style={{
              transform: `translate3d(${camera.panX.toFixed(1)}px, ${camera.panY.toFixed(1)}px, 0) scale(${camera.zoom})`,
              transformOrigin: '50% 50%',
            }}
            className="relative w-full h-full will-change-transform"
          >
            {group.subjects.map((subject) => {
              const colorKey = resolveSubjectBlobColorKey(subject);
              const sizeKey = resolveSubjectBlobSizeKey(subject);
              const pal = SUBJECT_BLOB_PALETTE[colorKey];
              const diameter = SUBJECT_BLOB_SIZES[sizeKey].diameter;
              const boxSize = getBlobBoxSize(diameter);
              const phys = ensurePhysics(subject.id);
              const initialPath = computeBlobPath(phys);
              const gradId = `nodes-blob-grad-${subject.id}`;
              const fillHighlight = darkMode ? pal.darkHighlight : pal.highlight;
              const fillBase = darkMode ? pal.darkBase : pal.base;
              const labelColor = darkMode ? pal.darkText : pal.text;
              const fontSizeClass =
                sizeKey === 'small'
                  ? 'text-[15px]'
                  : sizeKey === 'large'
                    ? 'text-[18px]'
                    : 'text-[16.5px]';

              return (
                <div
                  key={subject.id}
                  ref={(el) => {
                    if (el) blobElRefs.current.set(subject.id, el);
                    else blobElRefs.current.delete(subject.id);
                  }}
                  data-subject-blob="true"
                  data-subject-id={subject.id}
                  data-blob-color={colorKey}
                  data-blob-size={sizeKey}
                  role="button"
                  tabIndex={0}
                  aria-label={`進入科目「${subject.name}」（${subject.mindMap.nodes.length} 個節點）`}
                  style={{ width: `${boxSize}px`, height: `${boxSize}px` }}
                  onPointerEnter={() => {
                    ensurePhysics(subject.id).hovered = true;
                  }}
                  onPointerLeave={() => {
                    ensurePhysics(subject.id).hovered = false;
                  }}
                  onPointerDown={(e) => handleBlobPointerDown(subject, e)}
                  onPointerMove={(e) => handleBlobPointerMove(subject, e)}
                  onPointerUp={(e) => handleBlobPointerUp(subject, e)}
                  onPointerCancel={(e) => handleBlobPointerUp(subject, e)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onEnterSubject(subject, window.innerWidth * 0.5, window.innerHeight * 0.5);
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setTouchFocusedId((prev) => (prev === subject.id ? null : subject.id));
                  }}
                  className={`nodes-subject-blob focus:outline-none ${
                    fadingOutId === subject.id ? 'fading-out' : ''
                  } ${touchFocusedId === subject.id ? 'touch-focused' : ''}`}
                >
                  <svg
                    className="nodes-blob-svg"
                    width="100%"
                    height="100%"
                    viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
                    overflow="visible"
                  >
                    <defs>
                      <radialGradient id={gradId} cx="36%" cy="32%" r="68%">
                        <stop offset="0%" stopColor={fillHighlight} />
                        <stop offset="100%" stopColor={fillBase} />
                      </radialGradient>
                    </defs>
                    <path
                      ref={(el) => {
                        if (el) blobPathRefs.current.set(subject.id, el);
                        else blobPathRefs.current.delete(subject.id);
                      }}
                      d={initialPath}
                      fill={`url(#${gradId})`}
                      stroke="none"
                    />
                  </svg>

                  {/* Hover / Focus Top-Center Edit & Delete Mini Circular Buttons */}
                  <div className="nodes-blob-actions">
                    <button
                      type="button"
                      data-blob-action="true"
                      data-edit-subject={subject.id}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenSubjectModal(subject);
                      }}
                      title="編輯科目"
                      aria-label={`編輯科目「${subject.name}」`}
                      className="nodes-mini-icon-btn"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-blob-action="true"
                      data-delete-subject={subject.id}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => handleDeleteSubjectBlob(subject, e)}
                      title="刪除科目"
                      aria-label={`刪除科目「${subject.name}」`}
                      className="nodes-mini-icon-btn del-btn"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Centered Subject Title */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center pointer-events-none">
                    <span
                      className={`font-semibold tracking-wide leading-snug break-words ${fontSizeClass}`}
                      style={{ color: labelColor }}
                    >
                      {subject.name}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Top-Left: ← 返回 Soft Pill */}
      <button
        type="button"
        data-board-control="true"
        data-subject-back-btn="true"
        onClick={onBackToLanding}
        className="nodes-soft-pill fixed top-5 sm:top-6 left-4 sm:left-6 z-40 h-10 px-4 rounded-full flex items-center gap-2 text-[14px] font-medium cursor-pointer"
        style={{ top: 'max(1.25rem, env(safe-area-inset-top, 1.25rem))' }}
      >
        <ArrowLeft className="w-4 h-4" />
        <span>返回</span>
      </button>

      {/* Top-Center: Room Header Pill (Icon + Room Name -> Edit Room | #RoomCode -> Copy | Quick Publish) */}
      <div
        className="fixed top-5 sm:top-6 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-200px)] sm:max-w-[540px] pointer-events-none"
        style={{ top: 'max(1.25rem, env(safe-area-inset-top, 1.25rem))' }}
      >
        <div
          data-board-control="true"
          data-room-header-pill="true"
          className="nodes-soft-pill pointer-events-auto h-10 pl-2 pr-2.5 rounded-full flex items-center gap-2 max-w-full"
        >
          <button
            type="button"
            data-edit-room-trigger="true"
            onClick={handleOpenRoomModal}
            title="編輯房間名稱與圖示"
            className="flex items-center gap-2 min-w-0 pr-1 rounded-full hover:opacity-80 transition-opacity cursor-pointer"
          >
            <span className="w-7 h-7 rounded-full bg-sageFill dark:bg-sageStroke/25 text-sageStroke dark:text-highlight-celadon flex items-center justify-center shrink-0">
              <RoomIconGlyph iconKey={group.iconKey ?? 'nodes'} />
            </span>
            <span className="text-[14px] font-semibold text-ink dark:text-ink-paper-light truncate">
              {group.name}
            </span>
          </button>

          {group.code && (
            <>
              <span className="w-px h-4 bg-line dark:bg-night-border shrink-0 hidden sm:inline-block" />
              <button
                type="button"
                data-room-code-chip="true"
                onClick={() => void handleCopyCode()}
                title="點擊複製房間碼"
                className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-paper dark:bg-night-elevated hover:bg-xuan-warm dark:hover:bg-night-border text-[12px] font-mono font-medium text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light transition-colors shrink-0 cursor-pointer"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3 h-3 text-sageStroke" />
                    <span>已複製</span>
                  </>
                ) : (
                  <span>#{group.code}</span>
                )}
              </button>
            </>
          )}

          {/* Live Room Collab / Local Status Indicator */}
          {isCollabSignedIn ? (
            autoConnectingToCollab ? (
              <span
                data-room-collab-badge="connecting"
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gold-radiant/15 text-ink dark:text-gold-radiant text-[11.5px] font-medium shrink-0"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-gold-radiant animate-pulse" />
                <span>進入共編中⋯</span>
              </span>
            ) : isRoomSyncedToCollab && cloud.realtimeStatus === 'connected' ? (
              <span
                data-room-collab-badge="live"
                title="已在即時共編房內，所有變動即時同步給夥伴並背景備份至本機"
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-pine-jade/12 text-pine-jade dark:text-highlight-celadon text-[11.5px] font-medium shrink-0 tabular-nums"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-pine-jade" />
                <span>
                  共編中
                  {onlineMembers.length > 0 ? ` · ${onlineMembers.length} 人` : ''}
                </span>
              </span>
            ) : isRoomSyncedToCollab && cloud.realtimeStatus === 'connecting' ? (
              <span
                data-room-collab-badge="connecting"
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gold-radiant/15 text-ink dark:text-gold-radiant text-[11.5px] font-medium shrink-0"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-gold-radiant animate-pulse" />
                <span>連線共編⋯</span>
              </span>
            ) : isRoomSyncedToCollab ? (
              <button
                type="button"
                data-room-collab-badge="reconnecting"
                onClick={onTriggerCloudSync}
                title="點此重新同步共編房間"
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cinnabar/12 text-cinnabar text-[11.5px] font-medium hover:opacity-85 transition-opacity shrink-0 cursor-pointer"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-cinnabar animate-pulse" />
                <span>重連共編</span>
              </button>
            ) : canQuickPublishRoom ? (
              <button
                type="button"
                data-publish-room-btn="true"
                disabled={publishingRoom}
                onClick={() => void handleQuickPublishRoom()}
                title="自動連線未完成，點此重試連上即時共編"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-mineral-cyan text-xuan-elevated text-[11.5px] font-semibold hover:opacity-90 disabled:opacity-55 transition-opacity shrink-0 cursor-pointer tactile-press"
              >
                <CloudUpload className="w-3.5 h-3.5 shrink-0" />
                <span>{publishingRoom ? '連線中⋯' : '連上共編'}</span>
              </button>
            ) : null
          ) : (
            <span
              data-room-collab-badge="local"
              className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-paper dark:bg-night-elevated text-muted dark:text-ink-mist text-[11px] font-medium shrink-0"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  cloud.personalDrive.connected ? 'bg-pine-jade' : 'bg-ink-mist'
                }`}
              />
              <span>{cloud.personalDrive.connected ? '個人雲端' : '本機'}</span>
            </span>
          )}
        </div>
      </div>

      {/* Top-Right: Unified Nodes Account / Cloud / Supabase / AI / Dark Mode Pill */}
      <div
        data-board-control="true"
        className="fixed top-5 sm:top-6 right-4 sm:right-6 z-40"
        style={{ top: 'max(1.25rem, env(safe-area-inset-top, 1.25rem))' }}
      >
        <CloudSyncWidget
          cloud={cloud}
          groups={groups ?? [group]}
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

      {/* Bottom-Left: Lightweight Board Zoom & Recenter Pill (55%–200%) */}
      <div
        data-board-control="true"
        data-subject-zoom-bar="true"
        className="nodes-soft-pill fixed bottom-6 sm:bottom-7 left-4 sm:left-7 z-40 h-10 px-1.5 rounded-full flex items-center gap-0.5 text-xs"
        style={{ bottom: 'max(1.5rem, env(safe-area-inset-bottom, 1.5rem))' }}
      >
        <button
          type="button"
          onClick={() => stepCameraZoom(-0.15)}
          disabled={camera.zoom <= MIN_ZOOM + 0.01}
          title="縮小科目白板"
          aria-label="縮小科目白板"
          className="w-7 h-7 rounded-full inline-flex items-center justify-center text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated disabled:opacity-35 transition-colors cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={resetCamera}
          title="重設視角為 100%"
          className="min-w-[44px] px-1 h-7 rounded-full font-mono tabular-nums text-[12px] font-medium text-ink dark:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated transition-colors cursor-pointer"
        >
          {Math.round(camera.zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => stepCameraZoom(0.15)}
          disabled={camera.zoom >= MAX_ZOOM - 0.01}
          title="放大科目白板"
          aria-label="放大科目白板"
          className="w-7 h-7 rounded-full inline-flex items-center justify-center text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated disabled:opacity-35 transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        {(camera.zoom !== 1 || Math.abs(camera.panX) > 2 || Math.abs(camera.panY) > 2) && (
          <>
            <span className="w-px h-4 bg-line dark:bg-night-border mx-0.5" />
            <button
              type="button"
              onClick={resetCamera}
              title="回中定位"
              aria-label="回中定位"
              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated transition-colors cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>

      {/* Bottom-Right: Primary Solid Charcoal "+ 添加科目" Pill */}
      <button
        type="button"
        data-board-control="true"
        data-add-subject-btn="true"
        onClick={() => handleOpenSubjectModal(null)}
        className="nodes-primary-pill fixed bottom-6 sm:bottom-7 right-4 sm:right-7 z-40 h-12 px-5 rounded-full flex items-center gap-2 text-[14.5px] font-medium tracking-wide cursor-pointer"
        style={{ bottom: 'max(1.5rem, env(safe-area-inset-bottom, 1.5rem))' }}
      >
        <Plus className="w-4 h-4 stroke-[2.2]" />
        <span>添加科目</span>
      </button>

      {/* Bottom-Left Floating Toast (positioned neatly above zoom bar, supports 5s Undo Delete) */}
      <AnimatePresence>
        {toastState && (
          <motion.div
            key="subject-board-toast"
            role="status"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.18 }}
            className="fixed bottom-20 left-4 sm:left-7 z-50 px-4 py-2.5 rounded-full bg-ink dark:bg-ink-paper-light text-paper dark:text-night-ink text-[13px] font-medium shadow-nodes-primary flex items-center gap-3 whitespace-nowrap"
          >
            <span>{toastState.text}</span>
            {toastState.undoSubject && (
              <button
                type="button"
                data-undo-delete-subject="true"
                onClick={handleUndoDeleteSubject}
                className="text-rootFill dark:text-gold-deep hover:underline underline-offset-2 font-semibold cursor-pointer"
              >
                復原
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal 1: Add / Edit Subject (with 16 Morandi Colors in 4×4 Grid + Small/Medium/Large Size) */}
      <AnimatePresence>
        {subjectModalOpen && (
          <motion.div
            key="subject-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setSubjectModalOpen(false);
            }}
            className="fixed inset-0 bg-ink/20 dark:bg-night-ink/70 backdrop-blur-[2px] flex items-center justify-center p-4 z-50"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="nodes-subject-modal-title"
              initial={{ opacity: 0, y: 10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-[400px] bg-surface dark:bg-night-slate border border-line/80 dark:border-night-line rounded-3xl p-6 shadow-nodes-modal"
            >
              <div className="flex items-center justify-between mb-5">
                <h2
                  id="nodes-subject-modal-title"
                  className="text-[17px] font-bold text-ink dark:text-ink-paper-light"
                >
                  {editingSubjectId ? '編輯科目' : '添加科目'}
                </h2>
                <button
                  type="button"
                  onClick={() => setSubjectModalOpen(false)}
                  aria-label="關閉科目視窗"
                  className="w-8 h-8 rounded-full hover:bg-paper dark:hover:bg-night-elevated flex items-center justify-center text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubjectFormSubmit} className="space-y-5">
                <div>
                  <label
                    htmlFor="nodes-subject-name"
                    className="block text-[13px] font-medium text-muted dark:text-ink-mist mb-2"
                  >
                    科目名稱
                  </label>
                  <input
                    ref={subjectNameInputRef}
                    id="nodes-subject-name"
                    type="text"
                    required
                    maxLength={16}
                    value={subjectNameDraft}
                    onChange={(e) => setSubjectNameDraft(e.target.value)}
                    placeholder="例如：憲法、系統架構、閱讀筆記"
                    className="w-full h-11 px-4 rounded-2xl bg-paper dark:bg-night-ink text-[14.5px] text-ink dark:text-ink-paper-light outline-none focus:ring-2 focus:ring-ink/20 dark:focus:ring-rootStroke/40 transition-all"
                  />
                </div>

                {/* 16 Morandi Soft Pastel Gradient Swatches (4×4 Grid) */}
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-[13px] font-medium text-muted dark:text-ink-mist">
                      柔和配色（16 色）
                    </span>
                    <span className="text-[12px] font-medium text-ink dark:text-ink-paper-light">
                      {selectedPaletteInfo.name}
                    </span>
                  </div>
                  <div
                    data-subject-color-grid="true"
                    className="grid grid-cols-4 sm:grid-cols-8 gap-2.5 sm:gap-2 justify-items-center"
                  >
                    {SUBJECT_BLOB_COLOR_ORDER.map((colorKey) => {
                      const pal = SUBJECT_BLOB_PALETTE[colorKey];
                      const active = selectedColor === colorKey;
                      const gradHi = darkMode ? pal.darkHighlight : pal.highlight;
                      const gradBase = darkMode ? pal.darkBase : pal.base;
                      return (
                        <button
                          key={colorKey}
                          type="button"
                          data-color-swatch={colorKey}
                          title={pal.name}
                          aria-label={pal.name}
                          aria-pressed={active}
                          onClick={() => setSelectedColor(colorKey)}
                          style={{
                            background: `radial-gradient(circle at 35% 32%, ${gradHi}, ${gradBase})`,
                          }}
                          className={`w-9 h-9 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                            active
                              ? 'scale-110 ring-2 ring-offset-2 ring-ink dark:ring-ink-paper-light ring-offset-surface dark:ring-offset-night-slate'
                              : 'hover:scale-105'
                          }`}
                        >
                          {active && (
                            <Check
                              className="w-3.5 h-3.5 stroke-[2.6]"
                              style={{ color: darkMode ? pal.darkText : pal.text }}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Size Selector (小 / 中 / 大) */}
                <div>
                  <span className="block text-[13px] font-medium text-muted dark:text-ink-mist mb-2.5">
                    尺寸大小
                  </span>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(['small', 'medium', 'large'] as const).map((sizeKey) => {
                      const item = SUBJECT_BLOB_SIZES[sizeKey];
                      const active = selectedSize === sizeKey;
                      const dotPx = sizeKey === 'small' ? 12 : sizeKey === 'large' ? 20 : 16;
                      return (
                        <button
                          key={sizeKey}
                          type="button"
                          data-size-choice={sizeKey}
                          onClick={() => setSelectedSize(sizeKey)}
                          className={`h-11 rounded-2xl flex items-center justify-center gap-2 text-[13.5px] font-medium transition-all cursor-pointer ${
                            active
                              ? 'bg-ink dark:bg-ink-paper-light text-paper dark:text-night-ink shadow-sm'
                              : 'bg-paper dark:bg-night-elevated text-ink dark:text-ink-paper-light hover:opacity-90'
                          }`}
                        >
                          <span
                            className={`rounded-full inline-block ${
                              active
                                ? 'bg-paper/85 dark:bg-night-ink/80'
                                : 'bg-ink/25 dark:bg-ink-paper-light/30'
                            }`}
                            style={{ width: `${dotPx}px`, height: `${dotPx}px` }}
                          />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-1 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSubjectModalOpen(false)}
                    className="flex-1 h-11 rounded-2xl bg-paper dark:bg-night-elevated text-[14px] font-medium text-ink dark:text-ink-paper-light hover:opacity-90 transition-opacity"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    data-subject-submit-btn="true"
                    className="nodes-primary-pill flex-1 h-11 rounded-2xl text-[14px] font-medium cursor-pointer"
                  >
                    {editingSubjectId ? '儲存變更' : '建立科目'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal 2: Room Settings (Edit Name, Choose 6 Geometric Icons, Copy Room Code, Danger Delete Group) */}
      <AnimatePresence>
        {roomModalOpen && (
          <motion.div
            key="room-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setRoomModalOpen(false);
            }}
            className="fixed inset-0 bg-ink/20 dark:bg-night-ink/70 backdrop-blur-[2px] flex items-center justify-center p-4 z-50"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="nodes-room-modal-title"
              initial={{ opacity: 0, y: 10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-[380px] bg-surface dark:bg-night-slate border border-line/80 dark:border-night-line rounded-3xl p-6 shadow-nodes-modal"
            >
              <div className="flex items-center justify-between mb-5">
                <h3
                  id="nodes-room-modal-title"
                  className="text-[17px] font-bold text-ink dark:text-ink-paper-light"
                >
                  房間設定
                </h3>
                <button
                  type="button"
                  onClick={() => setRoomModalOpen(false)}
                  aria-label="關閉房間設定"
                  className="w-8 h-8 rounded-full hover:bg-paper dark:hover:bg-night-elevated flex items-center justify-center text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleRoomFormSubmit} className="space-y-5">
                <div>
                  <label
                    htmlFor="nodes-room-name-input"
                    className="block text-[13px] font-medium text-muted dark:text-ink-mist mb-2"
                  >
                    房間名稱
                  </label>
                  <input
                    ref={roomNameInputRef}
                    id="nodes-room-name-input"
                    type="text"
                    required
                    maxLength={24}
                    value={roomNameDraft}
                    onChange={(e) => setRoomNameDraft(e.target.value)}
                    placeholder="例如：法研讀書會"
                    className="w-full h-11 px-4 rounded-2xl bg-paper dark:bg-night-ink text-[14.5px] text-ink dark:text-ink-paper-light outline-none focus:ring-2 focus:ring-ink/20 dark:focus:ring-rootStroke/40 transition-all"
                  />
                </div>

                <div>
                  <span className="block text-[13px] font-medium text-muted dark:text-ink-mist mb-2.5">
                    幾何圖示
                  </span>
                  <div className="grid grid-cols-6 gap-2">
                    {ROOM_ICON_KEYS.map((item) => {
                      const active = roomIconDraft === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          title={item.label}
                          aria-label={item.label}
                          onClick={() => setRoomIconDraft(item.key)}
                          className={`h-11 rounded-2xl flex items-center justify-center transition-all cursor-pointer ${
                            active
                              ? 'bg-ink dark:bg-ink-paper-light text-paper dark:text-night-ink shadow-sm scale-105'
                              : 'bg-paper dark:bg-night-elevated text-ink dark:text-ink-paper-light hover:opacity-85'
                          }`}
                        >
                          <RoomIconGlyph iconKey={item.key} />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {group.code && (
                  <div className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-paper dark:bg-night-ink">
                    <span className="text-[12.5px] text-muted dark:text-ink-mist">房間碼</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyCode()}
                      className="inline-flex items-center gap-1.5 font-mono text-[13px] font-semibold text-ink dark:text-ink-paper-light hover:underline underline-offset-2 cursor-pointer"
                    >
                      <span>#{group.code}</span>
                      <Copy className="w-3.5 h-3.5 text-muted dark:text-ink-mist" />
                    </button>
                  </div>
                )}

                <div className="pt-1 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setRoomModalOpen(false)}
                    className="flex-1 h-11 rounded-2xl bg-paper dark:bg-night-elevated text-[14px] font-medium text-ink dark:text-ink-paper-light hover:opacity-90 transition-opacity"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="nodes-primary-pill flex-1 h-11 rounded-2xl text-[14px] font-medium cursor-pointer"
                  >
                    儲存設定
                  </button>
                </div>
              </form>

              {/* Danger Zone: Permanently Delete Entire Group (Syncs to Cloud/Supabase) */}
              <div className="mt-5 pt-4 border-t border-line dark:border-night-line">
                {!confirmDeleteRoom ? (
                  <button
                    type="button"
                    data-room-delete-btn="true"
                    onClick={() => setConfirmDeleteRoom(true)}
                    className="w-full h-10 rounded-2xl bg-danger-fill dark:bg-danger/15 text-danger dark:text-danger-soft text-[13.5px] font-medium hover:opacity-90 transition-opacity inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>刪除整個群組</span>
                  </button>
                ) : (
                  <div className="rounded-2xl bg-danger-fill/80 dark:bg-danger/15 border border-danger/30 p-3 space-y-2.5">
                    <p className="text-xs text-danger dark:text-danger-soft leading-relaxed text-center font-medium">
                      確定永久刪除「{group.name}」與內部 {group.subjects.length} 個科目？
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRoom(false)}
                        className="h-9 rounded-xl bg-surface dark:bg-night-elevated text-xs font-medium text-ink dark:text-ink-paper-light"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        data-room-delete-confirm="true"
                        onClick={handleConfirmDeleteGroup}
                        className="h-9 rounded-xl bg-danger text-surface text-xs font-medium hover:opacity-90"
                      >
                        確定刪除
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default GroupIslandsPage;
