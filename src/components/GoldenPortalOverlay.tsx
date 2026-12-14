import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { PortalTransitionState } from '../types';

export interface GoldenPortalOverlayProps {
  readonly portal: PortalTransitionState;
}

const EASE_OUT_STRONG: readonly [number, number, number, number] = [0.23, 1, 0.32, 1];
const EASE_CLOUD_SOAR: readonly [number, number, number, number] = [0.32, 0.04, 0.22, 1];

/**
 * Pure multi-lobe CSS radial-gradient cloud textures that feather natively to transparent —
 * ZERO filter: blur() and ZERO backdrop-filter so every frame stays 100% GPU compositor-only.
 */
const CLOUD_LEFT_BANK_BG = [
  'radial-gradient(ellipse 46% 38% at 34% 46%, var(--xuan-elevated) 0%, var(--xuan-paper) 52%, transparent 82%)',
  'radial-gradient(ellipse 42% 34% at 62% 36%, var(--xuan-elevated) 0%, var(--xuan-paper) 48%, transparent 80%)',
  'radial-gradient(ellipse 48% 36% at 54% 66%, var(--xuan-paper) 0%, var(--ink-mist) 42%, transparent 78%)',
  'radial-gradient(ellipse 36% 32% at 22% 62%, var(--xuan-paper) 0%, transparent 74%)',
].join(', ');

const CLOUD_RIGHT_BANK_BG = [
  'radial-gradient(ellipse 46% 38% at 66% 46%, var(--xuan-elevated) 0%, var(--xuan-paper) 52%, transparent 82%)',
  'radial-gradient(ellipse 42% 34% at 38% 36%, var(--xuan-elevated) 0%, var(--xuan-paper) 48%, transparent 80%)',
  'radial-gradient(ellipse 48% 36% at 46% 66%, var(--xuan-paper) 0%, var(--ink-mist) 42%, transparent 78%)',
  'radial-gradient(ellipse 36% 32% at 78% 62%, var(--xuan-paper) 0%, transparent 74%)',
].join(', ');

const CLOUD_UPPER_CANOPY_BG = [
  'radial-gradient(ellipse 42% 56% at 28% 38%, var(--xuan-elevated) 0%, var(--xuan-paper) 50%, transparent 82%)',
  'radial-gradient(ellipse 44% 60% at 54% 32%, var(--xuan-elevated) 0%, var(--xuan-paper) 52%, transparent 84%)',
  'radial-gradient(ellipse 40% 54% at 76% 42%, var(--xuan-paper) 0%, var(--ink-mist) 38%, transparent 80%)',
].join(', ');

const CLOUD_FOREGROUND_LEFT_BG = [
  'radial-gradient(ellipse 56% 52% at 60% 54%, var(--xuan-elevated) 0%, var(--xuan-paper) 48%, transparent 82%)',
  'radial-gradient(ellipse 44% 42% at 36% 68%, var(--xuan-paper) 0%, transparent 76%)',
].join(', ');

const CLOUD_FOREGROUND_RIGHT_BG = [
  'radial-gradient(ellipse 56% 52% at 40% 54%, var(--xuan-elevated) 0%, var(--xuan-paper) 48%, transparent 82%)',
  'radial-gradient(ellipse 44% 42% at 64% 68%, var(--xuan-paper) 0%, transparent 76%)',
].join(', ');

export const GoldenPortalOverlay: React.FC<GoldenPortalOverlayProps> = ({ portal }) => {
  const isBambooDolly = portal.mode === 'bamboo-gold-suction';
  const isIslandCloudPierce = portal.mode === 'island-cloud-pierce';

  return (
    <AnimatePresence>
      {portal.active && (
        <motion.div
          key={`portal-${portal.mode}`}
          aria-hidden="true"
          className="fixed inset-0 z-50 pointer-events-none overflow-hidden"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT_STRONG }}
        >
          {/* ===================================================================
              MODE 1: BAMBOO CALLIGRAPHY GOLD SUCTION (Scene 1 -> Scene 2)
              100% compositor-only (transform + opacity ONLY, zero blur/backdropFilter).
              0-680ms stays crystal clear so ONLY the clicked slip's carved text
              blazes incandescent gold; 680-1920ms pulls smoothly through a soft
              radial golden shimmer veil that peaks around 1420-1600ms and dissolves.
              =================================================================== */}
          {isBambooDolly && (
            <>
              {/* Narrow vertical golden shimmer filament aligned to the clicked slip */}
              <motion.div
                className="absolute w-24 sm:w-28 h-80 sm:h-96 -ml-12 sm:-ml-14 -mt-40 sm:-mt-48"
                style={{
                  left: `${portal.originX}%`,
                  top: `${portal.originY}%`,
                  willChange: 'transform, opacity',
                  background:
                    'radial-gradient(ellipse 44% 50% at 50% 50%, rgba(255, 249, 220, 0.56) 0%, rgba(245, 208, 112, 0.26) 40%, rgba(212, 162, 58, 0.08) 68%, transparent 100%)',
                }}
                initial={{ opacity: 0, transform: 'scale3d(0.9, 0.9, 1)' }}
                animate={{
                  opacity: [0, 0.14, 0.62, 0.72, 0],
                  transform: [
                    'scale3d(0.9, 0.9, 1)',
                    'scale3d(1.04, 1.04, 1)',
                    'scale3d(1.85, 1.85, 1)',
                    'scale3d(2.8, 2.8, 1)',
                    'scale3d(3.2, 3.2, 1)',
                  ],
                }}
                transition={{
                  duration: 1.9,
                  times: [0, 0.34, 0.68, 0.79, 1],
                  ease: EASE_OUT_STRONG,
                }}
              />

              {/* Pure-gradient warm golden radiance wash peaking seamlessly at Scene 2 handoff */}
              <motion.div
                className="absolute inset-0"
                style={{
                  transformOrigin: `${portal.originX}% ${portal.originY}%`,
                  willChange: 'transform, opacity',
                  background: `radial-gradient(ellipse 68% 64% at ${portal.originX}% ${portal.originY}%, rgba(255, 248, 214, 0.62) 0%, rgba(245, 212, 122, 0.28) 42%, rgba(212, 162, 58, 0.08) 72%, transparent 100%)`,
                }}
                initial={{ opacity: 0, transform: 'scale3d(0.94, 0.94, 1)' }}
                animate={{
                  opacity: [0, 0, 0.22, 0.74, 0],
                  transform: [
                    'scale3d(0.94, 0.94, 1)',
                    'scale3d(1, 1, 1)',
                    'scale3d(1.16, 1.16, 1)',
                    'scale3d(1.36, 1.36, 1)',
                    'scale3d(1.48, 1.48, 1)',
                  ],
                }}
                transition={{
                  duration: 1.92,
                  times: [0, 0.38, 0.64, 0.77, 1],
                  ease: EASE_OUT_STRONG,
                }}
              />

              {/* Clean pure-opacity Xuan crossfade veil (ZERO backdrop-filter!) */}
              <motion.div
                className="absolute inset-0 bg-xuan-paper dark:bg-night-ink"
                style={{ willChange: 'opacity' }}
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 0, 0.12, 0.94, 0] }}
                transition={{
                  duration: 1.92,
                  times: [0, 0.42, 0.66, 0.78, 1],
                  ease: EASE_OUT_STRONG,
                }}
              />
            </>
          )}

          {/* ===================================================================
              MODE 2: ISLAND CLOUD-PIERCING SOAR (Scene 2 -> Scene 3)
              ZERO GOLD! ZERO filter: blur()!
              5 naturally-soft multi-lobe radial-gradient Xuan ink-cloud layers
              sweeping outward left/right/upward via pure translate3d + scale3d + opacity.
              =================================================================== */}
          {isIslandCloudPierce && (
            <div className="absolute inset-0 overflow-hidden">
              {/* Layer 1 (Deep Distant Mountain Haze): expanding soft radial mist centered on island */}
              <motion.div
                className="absolute inset-0"
                style={{
                  transformOrigin: `${portal.originX}% ${portal.originY}%`,
                  willChange: 'transform, opacity',
                  background: `radial-gradient(ellipse 64% 58% at ${portal.originX}% ${portal.originY}%, var(--xuan-elevated) 0%, var(--xuan-paper) 46%, transparent 88%)`,
                }}
                initial={{ opacity: 0, transform: 'scale3d(0.92, 0.92, 1)' }}
                animate={{
                  opacity: [0, 0.52, 0.88, 0],
                  transform: [
                    'scale3d(0.92, 0.92, 1)',
                    'scale3d(1.32, 1.32, 1)',
                    'scale3d(2.05, 2.05, 1)',
                    'scale3d(2.45, 2.45, 1)',
                  ],
                }}
                transition={{
                  duration: 1.52,
                  times: [0, 0.36, 0.68, 1],
                  ease: EASE_CLOUD_SOAR,
                }}
              />

              {/* Layer 2 (Mid-Left Xuan Cloud Bank): billowing multi-lobe bank sweeping outward left */}
              <motion.div
                className="absolute -left-[14%] top-[2%] w-[82vw] h-[92vh]"
                style={{
                  willChange: 'transform, opacity',
                  backgroundImage: CLOUD_LEFT_BANK_BG,
                }}
                initial={{
                  opacity: 0,
                  transform: 'translate3d(16%, 2%, 0) scale3d(0.9, 0.9, 1)',
                }}
                animate={{
                  opacity: [0, 0.9, 0.84, 0],
                  transform: [
                    'translate3d(16%, 2%, 0) scale3d(0.9, 0.9, 1)',
                    'translate3d(-4%, 1%, 0) scale3d(1.22, 1.22, 1)',
                    'translate3d(-36%, 4%, 0) scale3d(1.82, 1.82, 1)',
                    'translate3d(-64%, 7%, 0) scale3d(2.3, 2.3, 1)',
                  ],
                }}
                transition={{
                  duration: 1.54,
                  times: [0, 0.34, 0.68, 1],
                  ease: EASE_CLOUD_SOAR,
                }}
              />

              {/* Layer 3 (Mid-Right Xuan Cloud Bank): billowing multi-lobe bank sweeping outward right */}
              <motion.div
                className="absolute -right-[14%] top-[4%] w-[82vw] h-[92vh]"
                style={{
                  willChange: 'transform, opacity',
                  backgroundImage: CLOUD_RIGHT_BANK_BG,
                }}
                initial={{
                  opacity: 0,
                  transform: 'translate3d(-16%, -2%, 0) scale3d(0.9, 0.9, 1)',
                }}
                animate={{
                  opacity: [0, 0.9, 0.84, 0],
                  transform: [
                    'translate3d(-16%, -2%, 0) scale3d(0.9, 0.9, 1)',
                    'translate3d(4%, -1%, 0) scale3d(1.22, 1.22, 1)',
                    'translate3d(36%, -4%, 0) scale3d(1.82, 1.82, 1)',
                    'translate3d(64%, -7%, 0) scale3d(2.3, 2.3, 1)',
                  ],
                }}
                transition={{
                  duration: 1.54,
                  times: [0, 0.34, 0.68, 1],
                  ease: EASE_CLOUD_SOAR,
                }}
              />

              {/* Layer 4 (Upper Ink-Mist Cloud Canopy): parting upward overhead as we pierce through */}
              <motion.div
                className="absolute inset-x-[-6%] -top-[10%] h-[58vh]"
                style={{
                  willChange: 'transform, opacity',
                  backgroundImage: CLOUD_UPPER_CANOPY_BG,
                }}
                initial={{
                  opacity: 0,
                  transform: 'translate3d(0, 14%, 0) scale3d(0.94, 0.94, 1)',
                }}
                animate={{
                  opacity: [0, 0.82, 0.72, 0],
                  transform: [
                    'translate3d(0, 14%, 0) scale3d(0.94, 0.94, 1)',
                    'translate3d(0, 1%, 0) scale3d(1.26, 1.26, 1)',
                    'translate3d(0, -26%, 0) scale3d(1.86, 1.86, 1)',
                    'translate3d(0, -52%, 0) scale3d(2.35, 2.35, 1)',
                  ],
                }}
                transition={{
                  duration: 1.5,
                  times: [0, 0.36, 0.68, 1],
                  ease: EASE_CLOUD_SOAR,
                }}
              />

              {/* Layer 5 (Foreground Twin Wispy Plumes): fastest split sweeping past lower edges */}
              <motion.div
                className="absolute left-0 bottom-[-8%] w-[68vw] h-[64vh]"
                style={{
                  willChange: 'transform, opacity',
                  backgroundImage: CLOUD_FOREGROUND_LEFT_BG,
                }}
                initial={{
                  opacity: 0,
                  transform: 'translate3d(26%, 6%, 0) scale3d(0.95, 0.95, 1)',
                }}
                animate={{
                  opacity: [0, 0.94, 0.82, 0],
                  transform: [
                    'translate3d(26%, 6%, 0) scale3d(0.95, 0.95, 1)',
                    'translate3d(2%, 4%, 0) scale3d(1.38, 1.38, 1)',
                    'translate3d(-44%, 10%, 0) scale3d(2.15, 2.15, 1)',
                    'translate3d(-76%, 16%, 0) scale3d(2.7, 2.7, 1)',
                  ],
                }}
                transition={{
                  duration: 1.54,
                  times: [0, 0.38, 0.7, 1],
                  ease: EASE_CLOUD_SOAR,
                }}
              />

              <motion.div
                className="absolute right-0 bottom-[-8%] w-[68vw] h-[64vh]"
                style={{
                  willChange: 'transform, opacity',
                  backgroundImage: CLOUD_FOREGROUND_RIGHT_BG,
                }}
                initial={{
                  opacity: 0,
                  transform: 'translate3d(-26%, 6%, 0) scale3d(0.95, 0.95, 1)',
                }}
                animate={{
                  opacity: [0, 0.94, 0.82, 0],
                  transform: [
                    'translate3d(-26%, 6%, 0) scale3d(0.95, 0.95, 1)',
                    'translate3d(-2%, 4%, 0) scale3d(1.38, 1.38, 1)',
                    'translate3d(44%, 10%, 0) scale3d(2.15, 2.15, 1)',
                    'translate3d(76%, 16%, 0) scale3d(2.7, 2.7, 1)',
                  ],
                }}
                transition={{
                  duration: 1.54,
                  times: [0, 0.38, 0.7, 1],
                  ease: EASE_CLOUD_SOAR,
                }}
              />

              {/* Brief crisp Xuan white-mist peak at Scene 3 handoff (1080ms) — pure opacity */}
              <motion.div
                className="absolute inset-0 bg-xuan-paper dark:bg-night-ink"
                style={{ willChange: 'opacity' }}
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 0.14, 0.9, 0] }}
                transition={{
                  duration: 1.54,
                  times: [0, 0.36, 0.7, 1],
                  ease: EASE_OUT_STRONG,
                }}
              />
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default GoldenPortalOverlay;
