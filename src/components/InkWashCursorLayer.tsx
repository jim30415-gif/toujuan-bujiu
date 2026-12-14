import React, { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { JIANGNAN_BACKDROP_URL } from '../assets/v2';

export interface InkWashCursorLayerProps {
  readonly darkMode: boolean;
  readonly paused?: boolean;
}

interface BlotVertex {
  readonly cos: number;
  readonly sin: number;
  readonly radiusMult: number;
}

interface InkRevealDrop {
  readonly x: number;
  readonly y: number;
  readonly bornAt: number;
  readonly durationMs: number;
  readonly startRadius: number;
  readonly endRadius: number;
  readonly aspectX: number;
  readonly aspectY: number;
  readonly rotation: number;
  readonly flipX: 1 | -1;
  readonly stampIndex: number;
}

const MAX_ACTIVE_DROPS = 26;
const STAMP_POOL_SIZE = 10;
const STAMP_CANVAS_SIZE = 224; // Pre-baked offscreen stamp bitmap (1 drawImage per drop!)
const STAMP_BASE_RADIUS = 64; // Base blot radius inside 224x224 stamp (leaves room for drip & splatters)
const VERTEX_COUNT = 24;
const DROP_BLOOM_MS = 1250;
const DROP_FADE_START_RATIO = 0.72; // Steady plateau ~1.25s -> ~10.8s (0% redraw CPU!)
const DROP_LIFESPAN_MIN_MS = 14200;
const DROP_LIFESPAN_SPAN_MS = 1800; // ~14.2s - 16.0s (~15s natural fade)
const FADE_ONLY_FRAME_MS = 33; // 30fps throttle during slow 4.5s fade-out

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function generateIrregularBlotVertices(): readonly BlotVertex[] {
  const p2 = Math.random() * Math.PI * 2;
  const p3 = Math.random() * Math.PI * 2;
  const p5 = Math.random() * Math.PI * 2;
  const p7 = Math.random() * Math.PI * 2;
  const p9 = Math.random() * Math.PI * 2;

  const a2 = 0.14 + Math.random() * 0.14;
  const a3 = 0.12 + Math.random() * 0.13;
  const a5 = 0.08 + Math.random() * 0.09;
  const a7 = 0.045 + Math.random() * 0.055;
  const a9 = 0.025 + Math.random() * 0.035;

  const dripAngle = Math.PI / 2 + (Math.random() - 0.5) * 0.85;
  const dripStrength = 0.24 + Math.random() * 0.32;
  const dripSharpness = 6 + Math.random() * 5;

  const flickAngle = (Math.random() - 0.5) * 0.7; // Aligned near +X so rotation aligns to motion
  const flickStrength = 0.22 + Math.random() * 0.26;

  const fingerAngle = Math.random() * Math.PI * 2;
  const fingerStrength = 0.16 + Math.random() * 0.22;

  const vertices: BlotVertex[] = [];
  for (let i = 0; i < VERTEX_COUNT; i += 1) {
    const theta = (i / VERTEX_COUNT) * Math.PI * 2;
    const harmonic =
      1 +
      a2 * Math.sin(2 * theta + p2) +
      a3 * Math.cos(3 * theta + p3) +
      a5 * Math.sin(5 * theta + p5) +
      a7 * Math.cos(7 * theta + p7) +
      a9 * Math.sin(9 * theta + p9);

    const dripBoost = dripStrength * Math.pow(Math.max(0, Math.cos(theta - dripAngle)), dripSharpness);
    const flickBoost = flickStrength * Math.pow(Math.max(0, Math.cos(theta - flickAngle)), 5);
    const fingerBoost = fingerStrength * Math.pow(Math.max(0, Math.cos(theta - fingerAngle)), 9);

    const radiusMult = Math.max(0.48, Math.min(1.56, harmonic + dripBoost + flickBoost + fingerBoost));
    vertices.push({
      cos: Math.cos(theta),
      sin: Math.sin(theta),
      radiusMult,
    });
  }
  return vertices;
}

function traceOrganicBlotPath(
  ctx: CanvasRenderingContext2D,
  vertices: readonly BlotVertex[],
  radius: number,
) {
  const len = vertices.length;
  const first = vertices[0];
  const last = vertices[len - 1];
  const startMidX = ((last.cos * last.radiusMult + first.cos * first.radiusMult) * radius) / 2;
  const startMidY = ((last.sin * last.radiusMult + first.sin * first.radiusMult) * radius) / 2;

  ctx.beginPath();
  ctx.moveTo(startMidX, startMidY);
  for (let i = 0; i < len; i += 1) {
    const curr = vertices[i];
    const next = vertices[(i + 1) % len];
    const cx = curr.cos * curr.radiusMult * radius;
    const cy = curr.sin * curr.radiusMult * radius;
    const mx = ((curr.cos * curr.radiusMult + next.cos * next.radiusMult) * radius) / 2;
    const my = ((curr.sin * curr.radiusMult + next.sin * next.radiusMult) * radius) / 2;
    ctx.quadraticCurveTo(cx, cy, mx, my);
  }
  ctx.closePath();
}

/**
 * Pre-bakes a pool of irregular calligraphy ink-blot alpha stamps ONCE off the hot loop.
 * Uses a one-time offscreen watercolor feather blur during stamp baking (0ms at runtime!)
 * for seamless Xuan-paper seepage edges with zero concentric banding, reducing per-frame
 * rendering to ONE single drawImage per drop.
 */
function createPrebakedStampPool(): readonly HTMLCanvasElement[] {
  const pool: HTMLCanvasElement[] = [];
  const half = STAMP_CANVAS_SIZE / 2;

  for (let idx = 0; idx < STAMP_POOL_SIZE; idx += 1) {
    const c = document.createElement('canvas');
    c.width = STAMP_CANVAS_SIZE;
    c.height = STAMP_CANVAS_SIZE;
    const ctx = c.getContext('2d');
    if (!ctx) continue;

    const vertices = generateIrregularBlotVertices();

    ctx.save();
    ctx.translate(half, half);

    // One-time offscreen watercolor feathering (0ms per animation frame!)
    ctx.filter = 'blur(7px)';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.96)';
    traceOrganicBlotPath(ctx, vertices, STAMP_BASE_RADIUS);
    ctx.fill();

    // Crisp inner wet core so the center of each irregular drop reveals the painting vividly
    ctx.filter = 'blur(2.5px)';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.92)';
    traceOrganicBlotPath(ctx, vertices, STAMP_BASE_RADIUS * 0.84);
    ctx.fill();

    // 3-4 soft irregular satellite splatters around the main blot
    ctx.filter = 'blur(3px)';
    const spCount = 3 + (idx % 2);
    for (let s = 0; s < spCount; s += 1) {
      const angle = s < 2 ? (Math.random() - 0.5) * 1.4 : Math.random() * Math.PI * 2;
      const dist = STAMP_BASE_RADIUS * (1.05 + Math.random() * 0.4);
      const sx = Math.cos(angle) * dist;
      const sy = Math.sin(angle) * dist;
      const r = 4.5 + Math.random() * 6;
      const rxRatio = 1 + Math.random() * 0.45;
      const ryRatio = 0.65 + Math.random() * 0.35;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(angle);
      ctx.scale(rxRatio, ryRatio);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.filter = 'none';
    ctx.restore();
    pool.push(c);
  }

  return pool;
}

/**
 * Builds compact offscreen Light (Xuan rice paper) and Dark (luminous moonlit ink) painting buffers
 * capped at <= 960px wide so one-time pixel preprocessing finishes in < 12ms with zero jank.
 */
function buildPaintingBuffers(
  img: HTMLImageElement,
  viewW: number,
  viewH: number,
): { readonly light: HTMLCanvasElement; readonly dark: HTMLCanvasElement } {
  const maxBufW = 960;
  const bufScale = Math.min(1, maxBufW / Math.max(1, viewW));
  const width = Math.max(1, Math.round(viewW * bufScale));
  const height = Math.max(1, Math.round(viewH * bufScale));

  const lightCanvas = document.createElement('canvas');
  lightCanvas.width = width;
  lightCanvas.height = height;
  const lightCtx = lightCanvas.getContext('2d', { willReadFrequently: true });

  const darkCanvas = document.createElement('canvas');
  darkCanvas.width = width;
  darkCanvas.height = height;
  const darkCtx = darkCanvas.getContext('2d');

  if (!lightCtx || !darkCtx) {
    return { light: lightCanvas, dark: darkCanvas };
  }

  const imgRatio = (img.naturalWidth || 1440) / (img.naturalHeight || 810);
  const viewRatio = width / height;
  let drawW = width;
  let drawH = height;
  let drawX = 0;
  let drawY = 0;
  if (viewRatio > imgRatio) {
    drawW = width;
    drawH = width / imgRatio;
    drawY = (height - drawH) / 2;
  } else {
    drawH = height;
    drawW = height * imgRatio;
    drawX = (width - drawW) / 2;
  }

  lightCtx.drawImage(img, drawX, drawY, drawW, drawH);

  try {
    const srcData = lightCtx.getImageData(0, 0, width, height);
    const lightPixels = srcData.data;
    const darkImgData = darkCtx.createImageData(width, height);
    const darkPixels = darkImgData.data;

    for (let i = 0; i < lightPixels.length; i += 4) {
      const r = lightPixels[i];
      const g = lightPixels[i + 1];
      const b = lightPixels[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      // Light Xuan Paper Buffer: fade pale paper & bright mist cleanly to transparent
      if (lum > 238) {
        lightPixels[i + 3] = 0;
      } else if (lum > 198) {
        const paperFade = (238 - lum) / 40;
        lightPixels[i + 3] = Math.round(paperFade * paperFade * 236);
      } else {
        lightPixels[i + 3] = 236;
      }

      // Dark Songyan Buffer: dark ink strokes become luminous pale moonlit ivory + celadon
      const inkStrength = (234 - lum) / 210;
      if (inkStrength <= 0.02) {
        darkPixels[i + 3] = 0;
      } else {
        const clampedInk = inkStrength > 1 ? 1 : inkStrength;
        const celadonBias = g > r ? (g - r) * 0.55 : 0;
        const warmRedBias = r > b ? (r - b) * 0.45 : 0;
        darkPixels[i] = Math.min(248, Math.round(224 - celadonBias * 0.55 + warmRedBias * 0.35));
        darkPixels[i + 1] = Math.min(248, Math.round(224 + celadonBias * 0.25));
        darkPixels[i + 2] = Math.min(245, Math.round(216 + celadonBias * 0.2 - warmRedBias * 0.25));
        darkPixels[i + 3] = Math.round(Math.pow(clampedInk, 0.85) * 212);
      }
    }

    lightCtx.putImageData(srcData, 0, 0);
    darkCtx.putImageData(darkImgData, 0, 0);
  } catch {
    darkCtx.filter = 'invert(1) contrast(0.85) brightness(0.92)';
    darkCtx.drawImage(img, drawX, drawY, drawW, drawH);
    darkCtx.filter = 'none';
  }

  return { light: lightCanvas, dark: darkCanvas };
}

/**
 * High-Performance Scene-1-Only Hidden Shuimo Ink-Painting Reveal Layer.
 * Optimizations for locked 60fps:
 * 1. Pre-baked irregular calligraphy ink-blot stamp pool (1 drawImage/drop vs 180 Beziers).
 * 2. 1x CSS resolution compositing + tight dirty-rect clipping (minimal GPU fill-rate).
 * 3. Zero-work steady-state plateau: skips redraw completely while drops sit calmly in
 *    their 1.25s..10.8s resting window, and throttles gentle fade-outs to 30fps.
 * 4. Deferred non-blocking painting buffer preparation + GPU layer isolation.
 */
export const InkWashCursorLayer: React.FC<InkWashCursorLayerProps> = ({
  darkMode,
  paused = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const darkModeRef = useRef<boolean>(darkMode);
  const pausedRef = useRef<boolean>(paused);
  const dropsRef = useRef<InkRevealDrop[]>([]);
  const forceRedrawRef = useRef<boolean>(false);
  const scheduleTickRef = useRef<(() => void) | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const resumeTimerRef = useRef<number | null>(null);
  const lastSpawnRef = useRef<{ x: number; y: number; time: number; nextDist: number } | null>(null);
  const reduceMotion = useReducedMotion();

  darkModeRef.current = darkMode;
  pausedRef.current = paused;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const displayCtx = canvas.getContext('2d', { alpha: true });
    if (!displayCtx) return undefined;

    if (reduceMotion) {
      dropsRef.current = [];
      displayCtx.clearRect(0, 0, canvas.width, canvas.height);
      return undefined;
    }

    const maskCanvas = document.createElement('canvas');
    const maskCtx = maskCanvas.getContext('2d', { alpha: true });
    if (!maskCtx) return undefined;

    let viewportW = window.innerWidth;
    let viewportH = window.innerHeight;
    let artImg: HTMLImageElement | null = null;
    let artBuffers: { readonly light: HTMLCanvasElement; readonly dark: HTMLCanvasElement } | null =
      null;
    let stampPool: readonly HTMLCanvasElement[] | null = null;
    let cancelled = false;
    let lastDrawTime = 0;
    let prevDirtyRect: { x: number; y: number; w: number; h: number } | null = null;
    let resizeDebounceTimer: number | null = null;

    const ensureStamps = () => {
      if (!stampPool) {
        stampPool = createPrebakedStampPool();
      }
      return stampPool;
    };

    const rebuildBuffers = () => {
      if (!artImg || !artImg.complete || artImg.naturalWidth === 0) return;
      artBuffers = buildPaintingBuffers(artImg, viewportW, viewportH);
      forceRedrawRef.current = true;
    };

    const resizeCanvas = (immediateBuffers = false) => {
      viewportW = Math.max(1, window.innerWidth);
      viewportH = Math.max(1, window.innerHeight);

      // 1x CSS pixel resolution keeps Shuimo painting crisp while using 4x fewer pixels than HiDPI
      canvas.width = viewportW;
      canvas.height = viewportH;
      canvas.style.width = `${viewportW}px`;
      canvas.style.height = `${viewportH}px`;

      maskCanvas.width = viewportW;
      maskCanvas.height = viewportH;
      prevDirtyRect = null;
      forceRedrawRef.current = true;

      if (immediateBuffers) {
        rebuildBuffers();
      } else {
        if (resizeDebounceTimer !== null) window.clearTimeout(resizeDebounceTimer);
        resizeDebounceTimer = window.setTimeout(() => {
          resizeDebounceTimer = null;
          if (!cancelled) {
            rebuildBuffers();
            scheduleNextTick();
          }
        }, 160);
      }
    };

    const clearAllTimers = () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = null;
      }
    };

    const scheduleNextTick = () => {
      if (cancelled || rafIdRef.current !== null) return;
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = null;
      }
      rafIdRef.current = window.requestAnimationFrame(drawFrame);
    };

    scheduleTickRef.current = scheduleNextTick;

    const drawFrame = (now: number) => {
      rafIdRef.current = null;

      if (pausedRef.current) {
        dropsRef.current = [];
        displayCtx.clearRect(0, 0, viewportW, viewportH);
        prevDirtyRect = null;
        return;
      }

      const active = dropsRef.current;
      if (active.length === 0) {
        if (prevDirtyRect) {
          displayCtx.clearRect(prevDirtyRect.x, prevDirtyRect.y, prevDirtyRect.w, prevDirtyRect.h);
          prevDirtyRect = null;
        }
        return;
      }

      if (!artBuffers) {
        // Painting buffer still finishing idle decode — wait briefly
        resumeTimerRef.current = window.setTimeout(scheduleNextTick, 40);
        return;
      }

      // Inspect lifecycle phases before doing any pixel work
      let hasBlooming = false;
      let hasFading = false;
      let earliestFadeInMs = Infinity;

      for (let i = 0; i < active.length; i += 1) {
        const drop = active[i];
        const age = now - drop.bornAt;
        if (age < DROP_BLOOM_MS) {
          hasBlooming = true;
        } else {
          const fadeStartMs = drop.durationMs * DROP_FADE_START_RATIO;
          if (age >= fadeStartMs) {
            hasFading = true;
          } else {
            const untilFade = fadeStartMs - age;
            if (untilFade < earliestFadeInMs) earliestFadeInMs = untilFade;
          }
        }
      }

      // If all drops are calmly resting in their plateau (1.25s..10.8s) and nothing changed,
      // sleep completely (0% CPU/GPU!) until the earliest drop reaches its fade phase.
      if (!hasBlooming && !hasFading && !forceRedrawRef.current) {
        if (Number.isFinite(earliestFadeInMs)) {
          resumeTimerRef.current = window.setTimeout(
            scheduleNextTick,
            Math.max(40, Math.min(2000, Math.floor(earliestFadeInMs))),
          );
        }
        return;
      }

      // During gentle fade-only phase (no active mouse blooming), throttle cleanly to 30fps
      if (!hasBlooming && hasFading && !forceRedrawRef.current) {
        const sinceLast = now - lastDrawTime;
        if (sinceLast < FADE_ONLY_FRAME_MS) {
          resumeTimerRef.current = window.setTimeout(
            scheduleNextTick,
            Math.max(8, Math.ceil(FADE_ONLY_FRAME_MS - sinceLast)),
          );
          return;
        }
      }

      lastDrawTime = now;
      forceRedrawRef.current = false;

      const stamps = ensureStamps();

      // Clear ONLY the previous dirty bounding rect on both mask & display canvases
      if (prevDirtyRect) {
        maskCtx.clearRect(prevDirtyRect.x, prevDirtyRect.y, prevDirtyRect.w, prevDirtyRect.h);
        displayCtx.clearRect(prevDirtyRect.x, prevDirtyRect.y, prevDirtyRect.w, prevDirtyRect.h);
      } else {
        maskCtx.clearRect(0, 0, viewportW, viewportH);
        displayCtx.clearRect(0, 0, viewportW, viewportH);
      }

      let minX = viewportW;
      let minY = viewportH;
      let maxX = 0;
      let maxY = 0;
      let writeIdx = 0;

      for (let i = 0; i < active.length; i += 1) {
        const drop = active[i];
        const age = now - drop.bornAt;
        if (age >= drop.durationMs) continue;

        active[writeIdx] = drop;
        writeIdx += 1;

        const lifeT = age / drop.durationMs;
        const bloomT = age >= DROP_BLOOM_MS ? 1 : age / DROP_BLOOM_MS;
        const fadeIn = age >= 460 ? 1 : easeOutQuart(age / 460);
        const fadeOut =
          lifeT <= DROP_FADE_START_RATIO
            ? 1
            : 1 - easeInOutSine((lifeT - DROP_FADE_START_RATIO) / (1 - DROP_FADE_START_RATIO));
        const alpha = fadeIn * fadeOut;
        if (alpha <= 0.005) continue;

        const currentRadius =
          drop.startRadius + (drop.endRadius - drop.startRadius) * easeOutQuart(bloomT);
        const stampScale = currentRadius / STAMP_BASE_RADIUS;
        const drawSize = STAMP_CANVAS_SIZE * stampScale;
        const halfDraw = drawSize * 0.5;
        const boundR = halfDraw * Math.max(drop.aspectX, drop.aspectY) + 4;

        if (drop.x - boundR < minX) minX = drop.x - boundR;
        if (drop.y - boundR < minY) minY = drop.y - boundR;
        if (drop.x + boundR > maxX) maxX = drop.x + boundR;
        if (drop.y + boundR > maxY) maxY = drop.y + boundR;

        const stamp = stamps[drop.stampIndex % stamps.length];
        if (!stamp) continue;

        maskCtx.save();
        maskCtx.globalAlpha = alpha;
        maskCtx.translate(drop.x, drop.y);
        maskCtx.rotate(drop.rotation);
        maskCtx.scale(drop.aspectX * drop.flipX, drop.aspectY);
        maskCtx.drawImage(stamp, -halfDraw, -halfDraw, drawSize, drawSize);
        maskCtx.restore();
      }

      active.length = writeIdx;

      if (active.length === 0 || maxX <= minX || maxY <= minY) {
        prevDirtyRect = null;
        return;
      }

      // Tight clamped dirty rectangle for GPU-friendly partial compositing
      const rx = Math.max(0, Math.floor(minX));
      const ry = Math.max(0, Math.floor(minY));
      const rw = Math.min(viewportW - rx, Math.ceil(maxX - rx));
      const rh = Math.min(viewportH - ry, Math.ceil(maxY - ry));

      if (rw > 0 && rh > 0) {
        const sourceArt = darkModeRef.current ? artBuffers.dark : artBuffers.light;
        const sx = (rx / viewportW) * sourceArt.width;
        const sy = (ry / viewportH) * sourceArt.height;
        const sw = (rw / viewportW) * sourceArt.width;
        const sh = (rh / viewportH) * sourceArt.height;

        displayCtx.globalCompositeOperation = 'source-over';
        displayCtx.drawImage(maskCanvas, rx, ry, rw, rh, rx, ry, rw, rh);
        displayCtx.globalCompositeOperation = 'source-in';
        displayCtx.drawImage(sourceArt, sx, sy, sw, sh, rx, ry, rw, rh);
        displayCtx.globalCompositeOperation = 'source-over';
        prevDirtyRect = { x: rx, y: ry, w: rw, h: rh };
      } else {
        prevDirtyRect = null;
      }

      // Schedule next frame ONLY as fast as currently needed
      if (hasBlooming) {
        rafIdRef.current = window.requestAnimationFrame(drawFrame);
      } else if (hasFading) {
        resumeTimerRef.current = window.setTimeout(scheduleNextTick, FADE_ONLY_FRAME_MS);
      } else if (Number.isFinite(earliestFadeInMs)) {
        resumeTimerRef.current = window.setTimeout(
          scheduleNextTick,
          Math.max(40, Math.min(2000, Math.floor(earliestFadeInMs))),
        );
      }
    };

    resizeCanvas(false);

    // Non-blocking deferred stamp + painting decode so Scene 1 initial paint is 0ms blocked
    const warmStartTimer = window.setTimeout(() => {
      if (cancelled) return;
      ensureStamps();
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        artImg = img;
        rebuildBuffers();
        if (dropsRef.current.length > 0) {
          scheduleNextTick();
        }
      };
      img.src = JIANGNAN_BACKDROP_URL;
    }, 30);

    const spawnIrregularDrop = (x: number, y: number, now: number, motionAngle: number) => {
      const jitterX = (Math.random() - 0.5) * 20;
      const jitterY = (Math.random() - 0.5) * 20;
      const sizeScale = 0.88 + Math.random() * 0.42;
      const startRadius = (24 + Math.random() * 14) * sizeScale;
      const endRadius = (88 + Math.random() * 48) * sizeScale;

      const list = dropsRef.current;
      if (list.length >= MAX_ACTIVE_DROPS) {
        list.shift();
      }

      list.push({
        x: x + jitterX,
        y: y + jitterY,
        bornAt: now,
        durationMs: DROP_LIFESPAN_MIN_MS + Math.random() * DROP_LIFESPAN_SPAN_MS,
        startRadius,
        endRadius,
        aspectX: 0.9 + Math.random() * 0.34,
        aspectY: 0.84 + Math.random() * 0.3,
        rotation: motionAngle + (Math.random() - 0.5) * 0.9,
        flipX: Math.random() < 0.5 ? 1 : -1,
        stampIndex: Math.floor(Math.random() * STAMP_POOL_SIZE),
      });
      forceRedrawRef.current = true;
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (pausedRef.current) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('[role="dialog"]')) return;

      const now = performance.now();
      const x = event.clientX;
      const y = event.clientY;
      const prev = lastSpawnRef.current;

      if (!prev || now - prev.time > 450) {
        const randAngle = Math.random() * Math.PI * 2;
        lastSpawnRef.current = { x, y, time: now, nextDist: 56 + Math.random() * 44 };
        spawnIrregularDrop(x, y, now, randAngle);
        scheduleNextTick();
        return;
      }

      const dx = x - prev.x;
      const dy = y - prev.y;
      const dist = Math.hypot(dx, dy);
      if (dist < prev.nextDist) return;

      const motionAngle = Math.atan2(dy, dx);
      spawnIrregularDrop(x, y, now, motionAngle);

      lastSpawnRef.current = {
        x,
        y,
        time: now,
        nextDist: 58 + Math.random() * 46,
      };
      scheduleNextTick();
    };

    const handlePointerLeave = () => {
      lastSpawnRef.current = null;
    };

    const handleResize = () => resizeCanvas(false);

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave, { passive: true });
    window.addEventListener('resize', handleResize, { passive: true });

    return () => {
      cancelled = true;
      scheduleTickRef.current = null;
      window.clearTimeout(warmStartTimer);
      if (resizeDebounceTimer !== null) window.clearTimeout(resizeDebounceTimer);
      clearAllTimers();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
      window.removeEventListener('resize', handleResize);
    };
  }, [reduceMotion]);

  // Trigger an immediate single-frame repaint when toggling Light/Dark mode while painting is revealed
  useEffect(() => {
    if (dropsRef.current.length === 0) return;
    forceRedrawRef.current = true;
    scheduleTickRef.current?.();
  }, [darkMode]);

  // Immediately clear revealed ink painting during full-viewport portal suction transitions
  useEffect(() => {
    if (!paused) return;
    dropsRef.current = [];
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [paused]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ transform: 'translate3d(0, 0, 0)' }}
      className="pointer-events-none fixed inset-0 z-[1]"
    />
  );
};

export default InkWashCursorLayer;
