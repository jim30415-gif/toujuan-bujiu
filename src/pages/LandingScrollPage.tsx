import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Plus, Trash2 } from 'lucide-react';
import BambooSlipItem from '../components/BambooSlipItem';
import CloudSyncWidget, { type CloudSyncWidgetProps } from '../components/CloudSyncWidget';
import GroupActionModal, { type GroupActionModalProps } from '../components/GroupActionModal';
import InkstoneOrnament from '../components/InkstoneOrnament';
import { InkWashCursorLayer } from '../components/InkWashCursorLayer';
import type {
  AuthActionResult,
  CloudConfigPatch,
  CloudSyncState,
  StudyGroup,
} from '../types';

export interface LandingScrollPageProps {
  readonly groups: readonly StudyGroup[];
  readonly cloud: CloudSyncState;
  readonly darkMode: boolean;
  readonly isPortalActive?: boolean;
  readonly onAddEmptySlip: () => string;
  readonly onCreateGroupOnSlip: GroupActionModalProps['onCreateGroup'];
  readonly onDeleteGroup?: (groupId: string) => void;
  readonly onJoinGroupByCode: GroupActionModalProps['onJoinGroup'];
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
}

interface BambooRollerCylinderProps {
  readonly bodyScaleRef: React.RefObject<HTMLDivElement>;
  readonly stavesRef: React.RefObject<HTMLDivElement>;
  readonly spiralRef: React.RefObject<SVGGElement>;
  readonly waistTieRef: React.RefObject<HTMLDivElement>;
  readonly isUnrolled: boolean;
  readonly onClick: () => void;
  readonly ariaLabel: string;
  readonly title: string;
}

const STAVE_REPEAT_WIDTH = 14; // px per rolled bamboo slat ridge for seamless cyclic rotation
const STAVE_SLATS = Array.from({ length: 14 }, (_, idx) => idx);

/**
 * Unified Persistent Rolled Bamboo Cylinder Spindle.
 * Serves as BOTH the initial centered collapsed bamboo scroll AND the left unrolled roller,
 * guaranteeing 100% visual continuity (zero cutout swap, naturally lit in both light & dark modes).
 * Rotates physically (spiral endcap + cyclic bamboo staves) and dynamically tapers thinner as
 * slips unroll rightward (or thickens when slips wind leftward back onto the roll).
 */
const BambooRollerCylinder: React.FC<BambooRollerCylinderProps> = ({
  bodyScaleRef,
  stavesRef,
  spiralRef,
  waistTieRef,
  isUnrolled,
  onClick,
  ariaLabel,
  title,
}) => {
  const uid = useId().replace(/:/g, '');

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      title={title}
      data-unrolled={isUnrolled ? 'true' : 'false'}
      className={[
        'group relative shrink-0 px-0.5 py-2 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-radiant cursor-pointer',
        isUnrolled ? 'tactile-press' : 'bamboo-roll-trigger',
      ].join(' ')}
    >
      {/* Subtle grounded ambient desk shadow behind cylinder (eliminates cutout look in dark mode) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-6 inset-y-4 rounded-full bamboo-roller-ambient-halo"
      />

      <div
        ref={bodyScaleRef}
        style={{ transformOrigin: 'right center' }}
        className="relative flex flex-col items-center w-[68px] sm:w-[78px] h-[396px] sm:h-[456px] max-h-[73dvh] will-change-transform"
      >
        {/* Top 3D Perspective Concentric Rolled-Bamboo Spiral Endcap (live rotating) */}
        <svg
          viewBox="0 0 64 26"
          className="relative z-20 -mb-[10px] w-full h-[22px] sm:h-[26px] overflow-visible shrink-0"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id={`${uid}-cap`} cx="44%" cy="40%" r="60%">
              <stop offset="0%" style={{ stopColor: 'var(--bamboo-honey-highlight)' }} />
              <stop offset="65%" style={{ stopColor: 'var(--bamboo-honey-mid)' }} />
              <stop offset="100%" style={{ stopColor: 'var(--bamboo-honey-shadow)' }} />
            </radialGradient>
          </defs>
          <ellipse
            cx="32"
            cy="13"
            rx="30"
            ry="11.5"
            fill={`url(#${uid}-cap)`}
            stroke="var(--bamboo-seam-dark)"
            strokeWidth="1.2"
          />
          {/* Perspective foreshortening wrapper so spiral rotates naturally in 3D oval plane */}
          <g transform="translate(32 13) scale(1 0.38)">
            <g ref={spiralRef}>
              <path
                d="M25 0 A25 25 0 1 1 -24 -4 A21 21 0 1 1 20 3 A16.5 16.5 0 1 1 -15 -3 A12 12 0 1 1 11 2 A7.5 7.5 0 1 1 -6 -1.5 A3.5 3.5 0 1 1 3 0"
                stroke="var(--bamboo-seam-dark)"
                strokeWidth="2.4"
                strokeLinecap="round"
                opacity="0.82"
              />
              {/* Radial bamboo slat cross-cut ticks around spiral */}
              <path
                d="M0 -24 V-18 M23 -6 L17 -4 M15 19 L11 14 M-16 18 L-12 13 M-24 -5 L-18 -3 M-10 -22 L-8 -16"
                stroke="var(--bamboo-seam-dark)"
                strokeWidth="1.8"
                strokeLinecap="round"
                opacity="0.65"
              />
              <circle cx="0" cy="0" r="3.2" fill="var(--bamboo-seam-dark)" opacity="0.78" />
            </g>
          </g>
        </svg>

        {/* Main Cylindrical Rolled Bamboo Body with Rotating Staves */}
        <div className="relative z-10 flex-1 w-full rounded-b-[18px] rounded-t-[6px] overflow-hidden border border-bamboo-bark/75 dark:border-night-ink/90 bamboo-roller-body">
          {/* Horizontally translating bamboo slat strip (100% GPU transform) */}
          <div
            ref={stavesRef}
            className="absolute inset-y-0 -left-[28px] flex h-full will-change-transform"
            style={{ width: `${STAVE_SLATS.length * STAVE_REPEAT_WIDTH}px` }}
          >
            {STAVE_SLATS.map((slat) => (
              <span
                key={slat}
                aria-hidden="true"
                style={{ width: `${STAVE_REPEAT_WIDTH}px` }}
                className="block h-full shrink-0 bamboo-slip-surface border-r border-bamboo-bark/85 dark:border-night-ink/85"
              />
            ))}
          </div>

          {/* Cylindrical 3D Light-to-Shadow Contour Overlay (naturally darkened edges in night mode) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bamboo-roller-shade"
          />

          {/* Subtle carved horizontal bamboo node grooves wrapping the cylinder */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-[24.5%] inset-x-0 h-[2px] bg-bamboo-bark/40 dark:bg-night-ink/55 border-b border-xuan-elevated/15 dark:border-bamboo-mid/10"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-[75.5%] inset-x-0 h-[2px] bg-bamboo-bark/40 dark:bg-night-ink/55 border-b border-xuan-elevated/15 dark:border-bamboo-mid/10"
          />

          {/* Upper Braided Hemp Cord wrapped around the rolled cylinder (aligns with slips) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-[11.2%] inset-x-0 h-[5.5px] flex flex-col justify-between"
          >
            <span className="block w-full h-[2px] bamboo-hemp-cord" />
            <span className="block w-full h-[2px] bamboo-hemp-cord opacity-90" />
          </div>

          {/* Lower Braided Hemp Cord wrapped around the rolled cylinder (aligns with slips) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-[11.2%] inset-x-0 h-[5.5px] flex flex-col justify-between"
          >
            <span className="block w-full h-[2px] bamboo-hemp-cord" />
            <span className="block w-full h-[2px] bamboo-hemp-cord opacity-90" />
          </div>

          {/* Center Waist Hemp Tie Band (tight when rolled up; loosens smoothly as scroll unrolls) */}
          <div
            ref={waistTieRef}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 -translate-y-1/2 inset-x-0 h-[9px] flex flex-col justify-between will-change-[opacity]"
          >
            <span className="block w-full h-[3.5px] bamboo-hemp-cord" />
            <span className="block w-full h-[3.5px] bamboo-hemp-cord opacity-95" />
          </div>
        </div>

        {/* Organic Trailing Hemp Twine Knot & Loose Cord Ends on Outer Left Waist */}
        <svg
          viewBox="0 0 38 78"
          className="pointer-events-none absolute top-[46%] -left-[16px] w-[26px] h-[56px] z-20 overflow-visible"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M32 14 C18 14 14 28 8 44 C5 52 4 62 7 70"
            stroke="var(--hemp-dark)"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M32 14 C18 14 14 28 8 44 C5 52 4 62 7 70"
            stroke="var(--hemp-light)"
            strokeWidth="1.4"
            strokeDasharray="3 3"
            strokeLinecap="round"
          />
          <path
            d="M32 18 C22 24 20 38 18 54"
            stroke="var(--hemp-mid)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle
            cx="30"
            cy="15"
            r="4.2"
            fill="var(--hemp-mid)"
            stroke="var(--hemp-dark)"
            strokeWidth="1.2"
          />
        </svg>

        {/* Soft Grounded Contact Shadow beneath cylinder (pure radial-gradient, zero blur) */}
        <span
          aria-hidden="true"
          className="pointer-events-none -mt-1 w-[112%] h-4 rounded-full bamboo-roller-contact-shadow"
        />
      </div>
    </button>
  );
};

export const LandingScrollPage: React.FC<LandingScrollPageProps> = ({
  groups,
  cloud,
  darkMode,
  isPortalActive = false,
  onAddEmptySlip,
  onCreateGroupOnSlip,
  onDeleteGroup,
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
}) => {
  const [isUnrolled, setIsUnrolled] = useState(false);
  const [isDraggingTrack, setIsDraggingTrack] = useState(false);
  const [selectedSlipId, setSelectedSlipId] = useState<string | null>(null);
  const [activatingSlipId, setActivatingSlipId] = useState<string | null>(null);
  const [modalSlipId, setModalSlipId] = useState<string | null>(null);
  const [pendingDeleteGroup, setPendingDeleteGroup] = useState<StudyGroup | null>(null);

  // Direct DOM refs for 120fps zero-re-render center->left roll, drag momentum & cylinder physics
  const rowRef = useRef<HTMLDivElement>(null);
  const rollerTranslateRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackContentRef = useRef<HTMLDivElement>(null);
  const creaseShadowRef = useRef<HTMLSpanElement>(null);
  const leftBodyScaleRef = useRef<HTMLDivElement>(null);
  const leftStavesRef = useRef<HTMLDivElement>(null);
  const leftSpiralRef = useRef<SVGGElement>(null);
  const waistTieRef = useRef<HTMLDivElement>(null);

  // Physics engine mutable refs
  const centerShiftRef = useRef(0);
  const unrolledAnchorRef = useRef(0); // Dynamic left roll stop based on group count (keeps small counts centered)
  const targetUnrolledAnchorRef = useRef(0);
  const hasMeasuredAnchorRef = useRef(false);
  const isUnrolledRef = useRef(false);
  const offsetRef = useRef(0);
  const maxScrollRef = useRef(0);
  const velocityRef = useRef(0);
  const targetOffsetRef = useRef<number | null>(null);
  const spinOffsetRef = useRef(0);
  const spinVelocityRef = useRef(0);
  const unrollProgressRef = useRef(0); // 0 = centered thick full roll; 1 = unrolled rightward from dynamic anchor
  const targetUnrollRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef(0);

  // Pointer drag state refs
  const dragStateRef = useRef<{
    active: boolean;
    engaged: boolean;
    pointerId: number;
    startX: number;
    startOffset: number;
    startTime: number;
    lastX: number;
    lastTime: number;
  }>({
    active: false,
    engaged: false,
    pointerId: -1,
    startX: 0,
    startOffset: 0,
    startTime: 0,
    lastX: 0,
    lastTime: 0,
  });
  const suppressClickUntilRef = useRef(0);
  const activateTimerRef = useRef<number | null>(null);
  const reduceMotion = useReducedMotion();

  /**
   * Synchronously applies GPU-composited transforms to the unified Bamboo Scroll:
   * - Center-to-balanced-anchor rolling travel (`rollerX: centerShift -> unrolledAnchor`)
   *   * Few groups: rolls only as far left as needed so the entire scroll stays balanced & centered
   *   * Many groups: smoothly reaches the far-left anchor (0) and activates horizontal press-drag scrolling
   * - Rightward bamboo-slip peeling reveal (glued seamlessly to the cylinder's right tangent edge)
   * - Physically accurate cylindrical rotation & thickness:
   *   * Collapsed (u=0): thickest (scaleX=1.0), centered on the Xuan paper desk
   *   * Unrolling (u: 0->1): rolls leftward & thins smoothly (1.0 -> 0.50) as slips peel out right
   *   * Dragging LEFT-TO-RIGHT (dx > 0, offset decreases / 越展開): left cylinder THINS (0.88 -> 0.42)
   *   * Dragging RIGHT-TO-LEFT (dx < 0, offset increases / 越收進左捲): left cylinder THICKENS (0.50 -> 0.88)
   */
  const applyTransforms = useCallback(() => {
    const u = unrollProgressRef.current;
    const centerShift = centerShiftRef.current;
    const unrolledAnchor = unrolledAnchorRef.current;
    const offset = offsetRef.current;
    const maxScroll = maxScrollRef.current;

    // 1. Unified bamboo roller horizontal position: centered (u=0) -> group-count-balanced anchor (u=1)
    const rollerX = unrolledAnchor + (centerShift - unrolledAnchor) * (1 - u);
    if (rollerTranslateRef.current) {
      rollerTranslateRef.current.style.transform = `translate3d(${rollerX.toFixed(2)}px, 0, 0)`;
    }
    if (creaseShadowRef.current) {
      creaseShadowRef.current.style.transform = `translate3d(${rollerX.toFixed(2)}px, 0, 0)`;
    }

    // 2. Physical rolling rotation synced with BOTH horizontal travel AND slip dragging
    // Rolling LEFT (rollerX decreases) or dragging slips LEFT into left roller (offset increases)
    // rotates the cylinder's front slats leftward; reverse rotates rightward proportionally.
    const rollTravelPx = -rollerX * 0.92;
    const totalRotationPx = offset + rollTravelPx + spinOffsetRef.current;

    const modStave =
      (((-totalRotationPx * 0.55) % STAVE_REPEAT_WIDTH) + STAVE_REPEAT_WIDTH) % STAVE_REPEAT_WIDTH;
    if (leftStavesRef.current) {
      leftStavesRef.current.style.transform = `translate3d(${modStave.toFixed(2)}px, 0, 0)`;
    }

    const angleDeg = totalRotationPx * 0.78;
    if (leftSpiralRef.current) {
      leftSpiralRef.current.style.transform = `rotate(${angleDeg.toFixed(2)}deg)`;
    }

    // 3. Physically accurate left cylinder diameter:
    // - Collapsed (u=0): full thick roll (1.0)
    // - Unrolled (u=1, offset=0): thin spindle (0.50) because slips are laid flat to the right
    // - Dragging RIGHT-TO-LEFT (dx < 0, offset grows -> slips wind INTO left roll): THICKENS (0.50 -> 0.88)
    // - Dragging LEFT-TO-RIGHT (dx > 0, offset shrinks / negative -> 越展開): THINS (0.88 -> 0.50 -> 0.42)
    const baseUnrolledScale = 0.5;
    const maxWoundScale = 0.88;
    let unrolledScale: number;
    if (maxScroll > 4) {
      const woundRatio = Math.max(-0.22, Math.min(1.12, offset / maxScroll));
      unrolledScale = baseUnrolledScale + woundRatio * (maxWoundScale - baseUnrolledScale);
    } else {
      const elasticRatio = Math.max(-0.34, Math.min(0.65, offset / 180));
      unrolledScale = baseUnrolledScale + elasticRatio * 0.24;
    }
    const targetScaleX = 1.0 * (1 - u) + unrolledScale * u;
    const leftScaleX = Math.max(0.4, Math.min(1.02, targetScaleX));

    if (leftBodyScaleRef.current) {
      leftBodyScaleRef.current.style.transform = `scaleX(${leftScaleX.toFixed(3)})`;
    }

    // Waist binding band stays taut when rolled up and loosens smoothly while unrolling
    if (waistTieRef.current) {
      const tieOpacity = Math.max(0.18, 1 - u * 0.82);
      waistTieRef.current.style.opacity = tieOpacity.toFixed(3);
    }

    // 4. Bamboo slips track position & clean peel-out reveal glued to the roller's right edge
    if (trackContentRef.current) {
      const trackX = rollerX - offset;
      trackContentRef.current.style.transform = `translate3d(${trackX.toFixed(2)}px, 0, 0)`;
    }

    const viewport = viewportRef.current;
    if (viewport) {
      const webkitStyle = viewport.style as CSSStyleDeclaration & { webkitClipPath?: string };
      if (u <= 0.012) {
        viewport.style.visibility = 'hidden';
        viewport.style.opacity = '0';
        viewport.style.pointerEvents = 'none';
        const collapsedClip = 'inset(-90px 100% -90px 0px)';
        viewport.style.clipPath = collapsedClip;
        webkitStyle.webkitClipPath = collapsedClip;
      } else if (u < 0.996) {
        const viewportW = viewport.clientWidth || window.innerWidth;
        const contentW = trackContentRef.current?.scrollWidth || viewportW;
        const availableRightSpan = Math.max(0, viewportW - rollerX);
        const contentSpan = Math.min(availableRightSpan, contentW + 28);
        const revealSpan = u * contentSpan;
        const leftClip = Math.max(0, rollerX - 4);
        const rightEdge = Math.min(viewportW, rollerX + revealSpan);
        const rightClip = Math.max(0, viewportW - rightEdge);
        const activeClip = `inset(-90px ${rightClip.toFixed(1)}px -90px ${leftClip.toFixed(1)}px)`;
        viewport.style.visibility = 'visible';
        viewport.style.opacity = Math.min(1, u * 3.6).toFixed(3);
        viewport.style.pointerEvents = u > 0.78 ? 'auto' : 'none';
        viewport.style.clipPath = activeClip;
        webkitStyle.webkitClipPath = activeClip;
      } else {
        viewport.style.visibility = 'visible';
        viewport.style.opacity = '1';
        viewport.style.pointerEvents = 'auto';
        // Keep left mask anchored to rollerX so rubber-banding slips disappear smoothly into the cylinder
        const openClip =
          rollerX > 1
            ? `inset(-90px -24px -90px ${Math.max(0, rollerX - 3).toFixed(1)}px)`
            : 'none';
        viewport.style.clipPath = openClip;
        webkitStyle.webkitClipPath = openClip;
      }
    }
  }, []);

  const stopPhysicsLoop = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const startPhysicsLoop = useCallback(() => {
    if (rafIdRef.current !== null) return;
    lastFrameTimeRef.current = performance.now();

    const step = (now: number) => {
      const dt = Math.min(32, Math.max(4, now - lastFrameTimeRef.current));
      lastFrameTimeRef.current = now;
      const frameRatio = dt / 16.667;

      let keepRunning = false;

      // 1. Center <-> Balanced-Left rolling & unroll/roll-up progression
      const unrollDelta = targetUnrollRef.current - unrollProgressRef.current;
      if (Math.abs(unrollDelta) > 0.0025) {
        const rate = targetUnrollRef.current > unrollProgressRef.current ? 0.115 : 0.13;
        unrollProgressRef.current += unrollDelta * Math.min(1, rate * frameRatio);
        keepRunning = true;
      } else {
        unrollProgressRef.current = targetUnrollRef.current;
      }

      // 1b. Smooth dynamic anchor glide when adding/deleting slips while unrolled
      const anchorDelta = targetUnrolledAnchorRef.current - unrolledAnchorRef.current;
      if (Math.abs(anchorDelta) > 0.35) {
        unrolledAnchorRef.current += anchorDelta * Math.min(1, 0.16 * frameRatio);
        keepRunning = true;
      } else {
        unrolledAnchorRef.current = targetUnrolledAnchorRef.current;
      }

      // 2. Gentle spin impulse decay (wheel nudge / add slip feedback)
      if (Math.abs(spinVelocityRef.current) > 0.08) {
        spinOffsetRef.current += spinVelocityRef.current * frameRatio;
        spinVelocityRef.current *= Math.pow(0.9, frameRatio);
        keepRunning = true;
      } else {
        spinVelocityRef.current = 0;
      }

      // 3. Track horizontal scroll physics (when user is not actively holding pointer)
      if (!dragStateRef.current.engaged) {
        const maxScroll = maxScrollRef.current;

        if (targetOffsetRef.current !== null) {
          const clampedTarget = Math.max(0, Math.min(maxScroll, targetOffsetRef.current));
          const delta = clampedTarget - offsetRef.current;
          if (Math.abs(delta) < 0.45) {
            offsetRef.current = clampedTarget;
            targetOffsetRef.current = null;
          } else {
            offsetRef.current += delta * Math.min(1, 0.2 * frameRatio);
            keepRunning = true;
          }
        } else {
          // Apply inertial momentum glide
          if (Math.abs(velocityRef.current) > 0.08) {
            offsetRef.current += velocityRef.current * dt;
            const isOutOfBounds = offsetRef.current < 0 || offsetRef.current > maxScroll;
            const friction = isOutOfBounds ? 0.72 : 0.93;
            velocityRef.current *= Math.pow(friction, frameRatio);
            keepRunning = true;
          } else {
            velocityRef.current = 0;
          }

          // Rubber-banding spring snap-back if beyond [0, maxScroll]
          if (offsetRef.current < 0) {
            offsetRef.current *= Math.pow(0.8, frameRatio);
            if (Math.abs(offsetRef.current) < 0.35) {
              offsetRef.current = 0;
            } else {
              keepRunning = true;
            }
          } else if (offsetRef.current > maxScroll) {
            const overscroll = offsetRef.current - maxScroll;
            const nextOverscroll = overscroll * Math.pow(0.8, frameRatio);
            if (nextOverscroll < 0.35) {
              offsetRef.current = maxScroll;
            } else {
              offsetRef.current = maxScroll + nextOverscroll;
              keepRunning = true;
            }
          }
        }
      }

      applyTransforms();

      if (keepRunning) {
        rafIdRef.current = window.requestAnimationFrame(step);
      } else {
        rafIdRef.current = null;
      }
    };

    rafIdRef.current = window.requestAnimationFrame(step);
  }, [applyTransforms]);

  const measureGeometry = useCallback(() => {
    const row = rowRef.current;
    const roller = rollerTranslateRef.current;
    const viewport = viewportRef.current;
    const content = trackContentRef.current;

    let rowLeft = 0;
    let rollerW = 78;
    let centerShift = 0;

    if (row && roller) {
      const rowRect = row.getBoundingClientRect();
      rowLeft = rowRect.left;
      rollerW = roller.offsetWidth || 78;
      // Exact horizontal offset that places the collapsed cylinder dead-center in the viewport
      centerShift = Math.max(0, window.innerWidth / 2 - (rowLeft + rollerW / 2));
      centerShiftRef.current = centerShift;
    }

    if (viewport && content) {
      const viewportW = viewport.clientWidth || 0;
      const contentW = content.scrollWidth || 0;

      // Dynamically compute the unrolled cylinder stop based on group count (contentW):
      // Thinned cylinder left edge = rowLeft + anchor + rollerW * 0.50;
      // Slips right edge = rowLeft + rollerW - 6 + anchor + contentW.
      // Solving (leftEdge + rightEdge) / 2 = window.innerWidth / 2 centers the entire scroll cleanly.
      const idealCenteredAnchor =
        (window.innerWidth - contentW - 1.5 * rollerW + 6) / 2 - rowLeft;
      const maxAnchorFittingViewport = Math.max(0, viewportW - contentW);
      const nextTargetAnchor = Math.max(
        0,
        Math.min(centerShift, maxAnchorFittingViewport, idealCenteredAnchor),
      );

      targetUnrolledAnchorRef.current = nextTargetAnchor;
      if (!hasMeasuredAnchorRef.current || reduceMotion || !isUnrolledRef.current) {
        unrolledAnchorRef.current = nextTargetAnchor;
        hasMeasuredAnchorRef.current = true;
      }

      const effectiveViewportW = Math.max(0, viewportW - nextTargetAnchor);
      const maxScroll = Math.max(0, contentW - effectiveViewportW);
      maxScrollRef.current = maxScroll;
      if (!dragStateRef.current.engaged && offsetRef.current > maxScroll) {
        offsetRef.current = maxScroll;
      }
    } else {
      targetUnrolledAnchorRef.current = 0;
      unrolledAnchorRef.current = 0;
      maxScrollRef.current = 0;
    }

    applyTransforms();

    if (
      isUnrolledRef.current &&
      !reduceMotion &&
      Math.abs(targetUnrolledAnchorRef.current - unrolledAnchorRef.current) > 0.5
    ) {
      startPhysicsLoop();
    }
  }, [applyTransforms, reduceMotion, startPhysicsLoop]);

  // Synchronously position the collapsed scroll dead-center BEFORE first paint (zero left-jump!)
  useLayoutEffect(() => {
    measureGeometry();
  }, [measureGeometry]);

  // Keep centered anchor and scroll bounds synced across resizes and slip additions/deletions
  useEffect(() => {
    const viewport = viewportRef.current;
    const content = trackContentRef.current;
    const rafMeasure = window.requestAnimationFrame(() => {
      measureGeometry();
    });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => measureGeometry());
      if (viewport) resizeObserver.observe(viewport);
      if (content) resizeObserver.observe(content);
      if (rowRef.current) resizeObserver.observe(rowRef.current);
    }
    window.addEventListener('resize', measureGeometry);

    return () => {
      window.cancelAnimationFrame(rafMeasure);
      window.removeEventListener('resize', measureGeometry);
      resizeObserver?.disconnect();
    };
  }, [groups.length, measureGeometry]);

  useEffect(() => {
    return () => {
      stopPhysicsLoop();
      if (activateTimerRef.current !== null) window.clearTimeout(activateTimerRef.current);
    };
  }, [stopPhysicsLoop]);

  const handleToggleRoll = useCallback(() => {
    if (!isUnrolled) {
      // Unroll: roll smoothly from CENTER -> balanced left anchor while tapering thinner and peeling slips right
      isUnrolledRef.current = true;
      setIsUnrolled(true);
      offsetRef.current = 0;
      targetOffsetRef.current = null;
      velocityRef.current = 0;
      measureGeometry();
      // Snap anchor directly to measured target before unrolling so travel starts cleanly from center -> target
      unrolledAnchorRef.current = targetUnrolledAnchorRef.current;

      if (reduceMotion) {
        unrollProgressRef.current = 1;
        targetUnrollRef.current = 1;
        applyTransforms();
      } else {
        targetUnrollRef.current = 1;
        startPhysicsLoop();
      }
      return;
    }

    // Roll back up: wind slips back into left cylinder, thicken to 1.0, and roll back to CENTER
    isUnrolledRef.current = false;
    setSelectedSlipId(null);
    setModalSlipId(null);
    setPendingDeleteGroup(null);
    setIsUnrolled(false);
    velocityRef.current = 0;

    if (reduceMotion) {
      offsetRef.current = 0;
      targetOffsetRef.current = null;
      unrollProgressRef.current = 0;
      targetUnrollRef.current = 0;
      applyTransforms();
    } else {
      targetOffsetRef.current = 0;
      targetUnrollRef.current = 0;
      startPhysicsLoop();
    }
  }, [isUnrolled, reduceMotion, measureGeometry, applyTransforms, startPhysicsLoop]);

  const handleTrackPointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!isUnrolled) return;
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      const targetEl = event.target as HTMLElement | null;
      if (targetEl?.closest('[data-roller-control="true"], [data-slip-delete="true"]')) return;

      velocityRef.current = 0;
      targetOffsetRef.current = null;
      dragStateRef.current = {
        active: true,
        engaged: false,
        pointerId: event.pointerId,
        startX: event.clientX,
        startOffset: offsetRef.current,
        startTime: performance.now(),
        lastX: event.clientX,
        lastTime: performance.now(),
      };
    },
    [isUnrolled],
  );

  const handleTrackPointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      if (!drag.active || drag.pointerId !== event.pointerId) return;

      const now = performance.now();
      const dxTotal = event.clientX - drag.startX;
      const heldMs = now - drag.startTime;

      if (!drag.engaged) {
        if (Math.abs(dxTotal) > 6 || (heldMs > 180 && Math.abs(dxTotal) > 2)) {
          drag.engaged = true;
          drag.startX = event.clientX;
          drag.startOffset = offsetRef.current;
          drag.lastX = event.clientX;
          drag.lastTime = now;
          setIsDraggingTrack(true);
          try {
            viewportRef.current?.setPointerCapture(event.pointerId);
          } catch {
            // Pointer capture may fail if pointer already left; drag continues gracefully
          }
        } else {
          return;
        }
      }

      const dxFromEngage = event.clientX - drag.startX;
      const rawOffset = drag.startOffset - dxFromEngage;
      const maxScroll = maxScrollRef.current;

      // Organic iOS-style rubber-banding resistance past left or right boundary
      let dampedOffset = rawOffset;
      if (rawOffset < 0) {
        const over = -rawOffset;
        dampedOffset = -(over / (1 + over * 0.0065)) * 0.45;
      } else if (rawOffset > maxScroll) {
        const over = rawOffset - maxScroll;
        dampedOffset = maxScroll + (over / (1 + over * 0.0065)) * 0.45;
      }

      const dt = Math.max(4, now - drag.lastTime);
      const stepDelta = -(event.clientX - drag.lastX);
      const instantVelocity = stepDelta / dt;
      velocityRef.current = velocityRef.current * 0.45 + instantVelocity * 0.55;

      drag.lastX = event.clientX;
      drag.lastTime = now;
      offsetRef.current = dampedOffset;
      applyTransforms();
    },
    [applyTransforms],
  );

  const handleTrackPointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      if (!drag.active || drag.pointerId !== event.pointerId) return;

      const wasEngaged = drag.engaged;
      drag.active = false;
      drag.engaged = false;

      if (wasEngaged) {
        suppressClickUntilRef.current = performance.now() + 140;
        setIsDraggingTrack(false);
        try {
          if (viewportRef.current?.hasPointerCapture(event.pointerId)) {
            viewportRef.current.releasePointerCapture(event.pointerId);
          }
        } catch {
          // Ignore release mismatch
        }
        velocityRef.current = Math.max(-2.4, Math.min(2.4, velocityRef.current));
        startPhysicsLoop();
      }
    },
    [startPhysicsLoop],
  );

  const handleTrackWheel = useCallback(
    (event: React.WheelEvent<HTMLDivElement>) => {
      if (!isUnrolled) return;
      const maxScroll = maxScrollRef.current;
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (Math.abs(delta) < 0.5) return;

      velocityRef.current = 0;
      const currentTarget = targetOffsetRef.current ?? offsetRef.current;
      if (maxScroll > 2) {
        targetOffsetRef.current = Math.max(0, Math.min(maxScroll, currentTarget + delta * 0.9));
      } else {
        spinVelocityRef.current = Math.max(-14, Math.min(14, delta * 0.14));
      }
      startPhysicsLoop();
    },
    [isUnrolled, startPhysicsLoop],
  );

  const triggerGroupEntry = useCallback(
    (group: StudyGroup, clientX: number, clientY: number) => {
      setActivatingSlipId(group.id);
      setSelectedSlipId(null);
      onEnterGroup(group, clientX, clientY);
      if (activateTimerRef.current !== null) {
        window.clearTimeout(activateTimerRef.current);
      }
      activateTimerRef.current = window.setTimeout(() => {
        setActivatingSlipId(null);
      }, 1960);
    },
    [onEnterGroup],
  );

  const handleSlipClick = useCallback(
    (group: StudyGroup, event: React.MouseEvent<HTMLButtonElement>) => {
      if (!isUnrolled) return;
      if (performance.now() < suppressClickUntilRef.current) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (group.isEmpty) {
        setSelectedSlipId(null);
        setModalSlipId(group.id);
        return;
      }

      const hasFineHover =
        typeof window !== 'undefined' &&
        window.matchMedia('(hover: hover) and (pointer: fine)').matches;

      if (!hasFineHover && selectedSlipId !== group.id) {
        setSelectedSlipId(group.id);
        return;
      }

      const rect = event.currentTarget.getBoundingClientRect();
      const originX = rect.left + rect.width / 2;
      const originY = rect.top + rect.height / 2;
      triggerGroupEntry(group, originX, originY);
    },
    [isUnrolled, selectedSlipId, triggerGroupEntry],
  );

  const handleAddEmptySlip = useCallback(() => {
    if (!isUnrolled) return;
    if (performance.now() < suppressClickUntilRef.current) return;
    onAddEmptySlip();
    setSelectedSlipId(null);

    window.requestAnimationFrame(() => {
      measureGeometry();
      if (maxScrollRef.current > 0) {
        targetOffsetRef.current = maxScrollRef.current;
        startPhysicsLoop();
      } else if (!reduceMotion) {
        spinVelocityRef.current = 6;
        startPhysicsLoop();
      }
    });
  }, [isUnrolled, onAddEmptySlip, measureGeometry, startPhysicsLoop, reduceMotion]);

  const handleRequestDeleteSlip = useCallback(
    (group: StudyGroup) => {
      if (!isUnrolled || !onDeleteGroup) return;
      if (performance.now() < suppressClickUntilRef.current) return;

      if (group.isEmpty) {
        onDeleteGroup(group.id);
        setSelectedSlipId((prev) => (prev === group.id ? null : prev));
        window.requestAnimationFrame(() => {
          measureGeometry();
        });
        return;
      }

      setPendingDeleteGroup(group);
    },
    [isUnrolled, onDeleteGroup, measureGeometry],
  );

  const handleConfirmDeleteGroup = useCallback(() => {
    if (!pendingDeleteGroup || !onDeleteGroup) return;
    const deletedId = pendingDeleteGroup.id;
    setPendingDeleteGroup(null);
    setSelectedSlipId((prev) => (prev === deletedId ? null : prev));
    onDeleteGroup(deletedId);

    window.requestAnimationFrame(() => {
      measureGeometry();
    });
  }, [pendingDeleteGroup, onDeleteGroup, measureGeometry]);

  useEffect(() => {
    if (!pendingDeleteGroup) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPendingDeleteGroup(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingDeleteGroup]);

  const handleGroupJoined = useCallback(
    (groupId: string) => {
      setSelectedSlipId(groupId);
      window.requestAnimationFrame(() => {
        measureGeometry();
        const viewport = viewportRef.current;
        const content = trackContentRef.current;
        if (!viewport || !content) return;
        const slipEl = content.querySelector<HTMLElement>(`[data-slip-id="${groupId}"]`);
        if (!slipEl) return;
        const effectiveViewportW = Math.max(0, viewport.clientWidth - unrolledAnchorRef.current);
        const target = Math.max(
          0,
          Math.min(
            maxScrollRef.current,
            slipEl.offsetLeft - effectiveViewportW / 2 + slipEl.offsetWidth / 2,
          ),
        );
        targetOffsetRef.current = target;
        startPhysicsLoop();
      });
    },
    [measureGeometry, startPhysicsLoop],
  );

  const emptySlipCount = groups.reduce((acc, g) => (g.isEmpty ? acc + 1 : acc), 0);

  return (
    <main
      className="relative w-full h-[100dvh] min-h-[100dvh] overflow-hidden select-none"
      onClick={(event) => {
        if (event.target === event.currentTarget && selectedSlipId) {
          setSelectedSlipId(null);
        }
      }}
    >
      {/* Scene-1-Only Pre-Painted Jiangnan Shuimo Ink Painting Revealed by Irregular Brush Drops (~15s fade) */}
      <InkWashCursorLayer darkMode={darkMode} paused={isPortalActive} />

      {/* Top-Right Corner: Hand-Painted Shuimo Ink-Wash Drifting Cloud (Zero visible text) */}
      <div
        className={`fixed z-30 transition-opacity duration-200 ${
          isPortalActive || activatingSlipId !== null
            ? 'opacity-0 pointer-events-none'
            : 'opacity-100'
        }`}
        style={{
          top: 'max(1.25rem, env(safe-area-inset-top, 1.25rem))',
          right: 'max(1.25rem, env(safe-area-inset-right, 1.25rem))',
        }}
      >
        <CloudSyncWidget
          cloud={cloud}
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
        />
      </div>

      {/* Bottom-Right Corner: Hand-Painted Shuimo Inkstone & Brush (Zero visible text) */}
      <div
        className={`fixed z-30 transition-opacity duration-200 ${
          isPortalActive || activatingSlipId !== null
            ? 'opacity-0 pointer-events-none'
            : 'opacity-100'
        }`}
        style={{
          bottom: 'max(1.15rem, env(safe-area-inset-bottom, 1.15rem))',
          right: 'max(1.25rem, env(safe-area-inset-right, 1.25rem))',
        }}
      >
        <InkstoneOrnament darkMode={darkMode} onToggleDarkMode={onToggleDarkMode} />
      </div>

      {/* Main Xuan Paper Stage — Unified Persistent Bamboo Scroll (Centered -> Dynamic Roll Left & Unrolls Right) */}
      <section
        aria-label={isUnrolled ? '已展開的竹簡書卷' : '竹簡書卷'}
        className="relative z-10 w-full h-full flex items-center justify-start pl-[5%] sm:pl-[8.5%] pr-[4%] sm:pr-[6%]"
        onClick={(event) => {
          if (event.target === event.currentTarget && selectedSlipId) {
            setSelectedSlipId(null);
          }
        }}
      >
        <div ref={rowRef} className="relative flex items-center w-full">
          {/* Single Persistent Rolled Bamboo Cylinder:
              - Collapsed: Centered dead-middle on the Xuan desk, full thickness (scaleX=1.0), ZERO visible text
              - On Click: Smoothly rolls leftward proportionally to group count while tapering thinner & peeling slips rightward
              - On Left Click again: Winds slips smoothly back inside, thickens to 1.0, and rolls back to center */}
          <div
            ref={rollerTranslateRef}
            data-roller-control="true"
            className="relative z-20 shrink-0 -mr-[6px] will-change-transform"
          >
            <BambooRollerCylinder
              bodyScaleRef={leftBodyScaleRef}
              stavesRef={leftStavesRef}
              spiralRef={leftSpiralRef}
              waistTieRef={waistTieRef}
              isUnrolled={isUnrolled}
              onClick={handleToggleRoll}
              ariaLabel={isUnrolled ? '收攏竹簡書卷' : '展開竹簡書卷'}
              title={isUnrolled ? '收攏竹簡' : '展開竹簡'}
            />
          </div>

          {/* Scrollbar-Free Press-and-Drag Bamboo Slip Viewport (Open Right Edge, NO Right Cylinder) */}
          <div
            ref={viewportRef}
            aria-hidden={!isUnrolled}
            data-dragging={isDraggingTrack ? 'true' : 'false'}
            onPointerDown={handleTrackPointerDown}
            onPointerMove={handleTrackPointerMove}
            onPointerUp={handleTrackPointerUp}
            onPointerCancel={handleTrackPointerUp}
            onWheel={handleTrackWheel}
            style={{
              touchAction: 'none',
              visibility: 'hidden',
              opacity: 0,
              pointerEvents: 'none',
              clipPath: 'inset(-90px 100% -90px 0px)',
            }}
            className={[
              'relative z-10 min-w-0 flex-1 bamboo-track-hidden-scroll py-14 sm:py-16 -my-12',
              isDraggingTrack ? 'cursor-grabbing' : 'cursor-grab',
            ].join(' ')}
          >
            {/* Subtle left rolled-under crease shadow tracking the cylinder's right tangent edge */}
            <span
              ref={creaseShadowRef}
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-14 bottom-14 sm:top-16 sm:bottom-16 w-3 z-20 will-change-transform bg-gradient-to-r from-bamboo-bark/35 to-transparent dark:from-night-ink/60"
            />

            <div
              ref={trackContentRef}
              className="relative inline-flex items-center will-change-transform pl-1.5 pr-3"
            >
              {/* Continuous Upper Braided Hemp Cord threading seamlessly behind all closely-joined slips */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-0 right-3 top-[11%] h-[5px] flex flex-col justify-between opacity-90 z-0"
              >
                <span className="block w-full h-[2px] bamboo-hemp-cord" />
                <span className="block w-full h-[1.5px] bamboo-hemp-cord opacity-85" />
              </div>

              {/* Continuous Lower Braided Hemp Cord threading seamlessly behind all closely-joined slips */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-0 right-3 bottom-[11%] h-[5px] flex flex-col justify-between opacity-90 z-0"
              >
                <span className="block w-full h-[2px] bamboo-hemp-cord" />
                <span className="block w-full h-[1.5px] bamboo-hemp-cord opacity-85" />
              </div>

              {/* Closely-Joined Slender Honey-Brown Bamboo Slips (2px seam rhythm) */}
              <div className="relative flex items-center gap-[2px]">
                {groups.map((group, index) => (
                  <div key={group.id} data-slip-id={group.id}>
                    <BambooSlipItem
                      group={group}
                      index={index}
                      totalCount={groups.length}
                      isSelected={selectedSlipId === group.id}
                      isActivating={activatingSlipId === group.id}
                      canDelete={Boolean(onDeleteGroup) && (!group.isEmpty || emptySlipCount > 1)}
                      onSlipClick={handleSlipClick}
                      onDeleteRequest={handleRequestDeleteSlip}
                    />
                  </div>
                ))}

                {/* Slender Trailing '+' Add-New-Empty-Slip Bamboo Key ending the open scroll cleanly */}
                <div className="relative shrink-0 z-10 hover:z-20">
                  <button
                    type="button"
                    draggable={false}
                    tabIndex={isUnrolled ? 0 : -1}
                    onClick={handleAddEmptySlip}
                    aria-label="新增空白竹簡"
                    title="新增空白竹簡"
                    className="group relative flex flex-col items-center justify-center w-[38px] sm:w-[44px] h-[364px] sm:h-[424px] max-h-[68dvh] rounded-[3px] bamboo-add-slat border border-dashed border-bamboo-bark/65 dark:border-bamboo-mid/50 hover:border-gold-radiant/80 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] tactile-press focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-radiant cursor-pointer"
                  >
                    {/* Matching Upper & Lower Braided Hemp Cord Pass-Throughs */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-[10.8%] -inset-x-[1px] h-[5px] bamboo-hemp-cord opacity-80"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-[10.8%] -inset-x-[1px] h-[5px] bamboo-hemp-cord opacity-80"
                    />

                    {/* Refined Compact Engraved '+' Glyph */}
                    <span className="inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-bamboo-bark/45 dark:border-bamboo-mid/50 bg-xuan-elevated/80 dark:bg-night-elevated/80 text-bamboo-bark dark:text-bamboo-light group-hover:border-gold-radiant group-hover:text-gold-deep dark:group-hover:text-gold-glow transition-opacity duration-150 shadow-xuan-whisper">
                      <Plus className="w-4 h-4 stroke-[1.75]" />
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Empty Slip Modal: Create New Study Group or Join by Code */}
      <GroupActionModal
        isOpen={modalSlipId !== null}
        targetSlipId={modalSlipId}
        onClose={() => setModalSlipId(null)}
        onCreateGroup={onCreateGroupOnSlip}
        onJoinGroup={onJoinGroupByCode}
        onEnterCreatedGroup={triggerGroupEntry}
        onGroupJoined={handleGroupJoined}
      />

      {/* Xuan-Paper Delete Bamboo Group Confirmation Modal */}
      <AnimatePresence>
        {pendingDeleteGroup && (
          <motion.div
            key="delete-group-backdrop"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-night-ink/35 dark:bg-night-ink/65 backdrop-blur-[4px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                setPendingDeleteGroup(null);
              }
            }}
          >
            <motion.div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="delete-group-title"
              aria-describedby="delete-group-desc"
              className="w-full max-w-[380px] rounded-2xl bg-xuan-elevated dark:bg-night-slate border border-ink-deep/10 dark:border-ink-paper-light/15 shadow-xuan-float p-5 sm:p-6 space-y-4"
              initial={{
                opacity: 0,
                scale: reduceMotion ? 1 : 0.95,
                y: reduceMotion ? 0 : 8,
              }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{
                opacity: 0,
                scale: reduceMotion ? 1 : 0.96,
                y: reduceMotion ? 0 : 6,
              }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            >
              <div className="flex items-start gap-3">
                <span className="shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-xl bg-cinnabar/10 dark:bg-cinnabar-soft/15 border border-cinnabar/25 text-cinnabar dark:text-cinnabar-soft">
                  <Trash2 className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <h2
                    id="delete-group-title"
                    className="font-kaiti text-lg font-medium text-ink-deep dark:text-ink-paper-light"
                  >
                    刪除竹簡群組
                  </h2>
                  <p
                    id="delete-group-desc"
                    className="text-xs sm:text-sm text-ink-wash dark:text-ink-mist leading-relaxed"
                  >
                    確定要刪除「
                    <span className="font-kaiti font-semibold text-ink-deep dark:text-ink-paper-light">
                      {pendingDeleteGroup.name}
                    </span>
                    」嗎？此群組內的{' '}
                    <span className="font-mono tabular-nums font-medium text-ink-deep dark:text-ink-paper-light">
                      {pendingDeleteGroup.subjects.length}
                    </span>{' '}
                    個科目心智圖將一併移除，且無法復原。
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingDeleteGroup(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-ink-deep/15 dark:border-ink-paper-light/15 bg-xuan-paper/85 dark:bg-night-elevated text-sm font-medium text-ink-deep dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-ink transition-colors duration-150 tactile-press cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteGroup}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-cinnabar dark:bg-cinnabar-soft text-xuan-elevated text-sm font-medium hover:opacity-90 transition-opacity duration-150 tactile-press cursor-pointer"
                >
                  確認刪除
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
};

export default LandingScrollPage;
