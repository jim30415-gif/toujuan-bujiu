import { useCallback, useEffect, useRef, useState } from 'react';
import type { PortalTransitionMode, PortalTransitionState, SceneView } from '../types';

const IDLE_PORTAL: PortalTransitionState = {
  active: false,
  mode: 'bamboo-gold-suction',
  label: '',
  originX: 50,
  originY: 50,
  targetView: 'landing',
};

export interface TriggerPortalParams {
  readonly mode: PortalTransitionMode;
  readonly label: string;
  readonly clientX?: number;
  readonly clientY?: number;
  readonly targetView: SceneView;
  readonly targetGroupId?: string;
  readonly targetSubjectId?: string;
  readonly onMidpointSwitch: () => void;
}

export function usePortalTransition() {
  const [portal, setPortal] = useState<PortalTransitionState>(IDLE_PORTAL);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const triggerPortal = useCallback(
    ({
      mode,
      label,
      clientX,
      clientY,
      targetView,
      targetGroupId,
      targetSubjectId,
      onMidpointSwitch,
    }: TriggerPortalParams) => {
      clearTimers();
      const reduceMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (reduceMotion) {
        onMidpointSwitch();
        return;
      }

      const rawX =
        typeof clientX === 'number' && window.innerWidth > 0
          ? (clientX / window.innerWidth) * 100
          : 50;
      const rawY =
        typeof clientY === 'number' && window.innerHeight > 0
          ? (clientY / window.innerHeight) * 100
          : 50;

      // Keep transform origin safely inside viewport bounds for natural optical perspective
      const originX = Math.max(8, Math.min(92, rawX));
      const originY = Math.max(12, Math.min(88, rawY));

      setPortal({
        active: true,
        mode,
        label,
        originX,
        originY,
        targetView,
        targetGroupId,
        targetSubjectId,
      });

      // Bamboo gold suction:
      //   0-680ms: unobstructed Gold Ignition Phase on clicked slip's carved calligraphy
      //   620-1560ms: silky compositor-only origin-locked dolly-in (scale3d 1.06 -> 3.4)
      //   1480ms: Scene 2 handoff; 1950ms: golden shimmer veil finishes dissolving
      // Island cloud pierce:
      //   0-1450ms: silky compositor-only origin-locked soar through 5 Xuan ink-cloud layers
      //   1080ms: Scene 3 handoff; 1580ms: foreground clouds finish parting
      const switchDelayMs = mode === 'bamboo-gold-suction' ? 1480 : 1080;
      const finishDelayMs = mode === 'bamboo-gold-suction' ? 1950 : 1580;

      const switchTimer = window.setTimeout(() => {
        onMidpointSwitch();
      }, switchDelayMs);

      const finishTimer = window.setTimeout(() => {
        setPortal(IDLE_PORTAL);
      }, finishDelayMs);

      timersRef.current = [switchTimer, finishTimer];
    },
    [clearTimers],
  );

  return {
    portal,
    triggerPortal,
  };
}
