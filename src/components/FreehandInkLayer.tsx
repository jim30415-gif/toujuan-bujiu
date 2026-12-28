import React, { useMemo } from 'react';
import { INK_TEXT_COLORS } from '../data/mockData';
import type { FreehandStroke, RemoteLiveStroke, StrokePoint } from '../types';
import { buildVariableWidthStrokePath } from '../utils/penStrokeEngine';

export interface FreehandInkLayerProps {
  readonly strokes: readonly FreehandStroke[];
  readonly activeStroke: FreehandStroke | null;
  readonly remoteLiveStrokes?: readonly RemoteLiveStroke[];
  readonly layer: 'highlighter' | 'brush';
  readonly eraserPreview?: {
    readonly x: number;
    readonly y: number;
    readonly radius: number;
  } | null;
  readonly hoverPreview?: {
    readonly x: number;
    readonly y: number;
    readonly radius: number;
    readonly color: string;
    readonly isEraser?: boolean;
  } | null;
}

const DEFAULT_INK_HEX = INK_TEXT_COLORS[0].hex;
const SVG_HALF_EXTENT = 3000;
const SVG_EXTENT = SVG_HALF_EXTENT * 2;

/**
 * Converts raw pointer samples into a smooth quadratic midpoint-interpolated SVG path
 * so freehand brush and highlighter annotations feel organic rather than jagged.
 */
export function pointsToSmoothSvgPath(points: readonly StrokePoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const pt = points[0];
    return `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)} L ${(pt.x + 0.1).toFixed(1)} ${(pt.y + 0.1).toFixed(1)}`;
  }
  if (points.length === 2) {
    const [p0, p1] = points;
    return `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} L ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const curr = points[i];
    const next = points[i + 1];
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    d += ` Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}, ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

function pointToSegmentDistanceSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq <= 0.0001) {
    return apx * apx + apy * apy;
  }
  const t = Math.max(0, Math.min(1, (apx * abx + apy * aby) / abLenSq));
  const closestX = ax + t * abx;
  const closestY = ay + t * aby;
  const dx = px - closestX;
  const dy = py - closestY;
  return dx * dx + dy * dy;
}

/**
 * Checks whether an eraser disc centered at (wx, wy) touches any segment of a stroke.
 */
export function doesStrokeIntersectPoint(
  stroke: FreehandStroke,
  wx: number,
  wy: number,
  eraserRadius: number,
): boolean {
  const pts = stroke.points;
  if (pts.length === 0) return false;
  const threshold = eraserRadius + stroke.size * 0.5;
  const thresholdSq = threshold * threshold;

  if (pts.length === 1) {
    const dx = wx - pts[0].x;
    const dy = wy - pts[0].y;
    return dx * dx + dy * dy <= thresholdSq;
  }

  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i];
    const b = pts[i + 1];
    if (pointToSegmentDistanceSq(wx, wy, a.x, a.y, b.x, b.y) <= thresholdSq) {
      return true;
    }
  }
  return false;
}

interface CachedStrokePath {
  readonly variablePath: string | null;
  readonly smoothPath: string;
}

const strokePathCache = new WeakMap<FreehandStroke, CachedStrokePath>();

function getCachedStrokePath(stroke: FreehandStroke): CachedStrokePath {
  const existing = strokePathCache.get(stroke);
  if (existing) return existing;
  const variablePath = buildVariableWidthStrokePath(stroke);
  const smoothPath = variablePath ? '' : pointsToSmoothSvgPath(stroke.points);
  const computed: CachedStrokePath = { variablePath, smoothPath };
  strokePathCache.set(stroke, computed);
  return computed;
}

export const FreehandInkLayer: React.FC<FreehandInkLayerProps> = React.memo(({
  strokes,
  activeStroke,
  remoteLiveStrokes = [],
  layer,
  eraserPreview = null,
  hoverPreview = null,
}) => {
  const renderedStrokes = useMemo(() => {
    const filtered = strokes.filter((s) => s.tool === layer);
    const liveExtras: FreehandStroke[] = [];
    for (const remote of remoteLiveStrokes) {
      if (remote.stroke.tool === layer) {
        liveExtras.push({
          ...remote.stroke,
          id: `remote-live-${remote.clientId}-${remote.stroke.id}`,
        });
      }
    }
    if (activeStroke && activeStroke.tool === layer) {
      liveExtras.push(activeStroke);
    }
    return liveExtras.length > 0 ? [...filtered, ...liveExtras] : filtered;
  }, [strokes, activeStroke, remoteLiveStrokes, layer]);

  const isHighlighter = layer === 'highlighter';
  const showEraser = layer === 'brush' && eraserPreview !== null;
  const showHover = layer === 'brush' && hoverPreview !== null && !showEraser;

  if (renderedStrokes.length === 0 && !showEraser && !showHover) {
    return null;
  }

  return (
    <svg
      aria-hidden="true"
      width={SVG_EXTENT}
      height={SVG_EXTENT}
      viewBox={`${-SVG_HALF_EXTENT} ${-SVG_HALF_EXTENT} ${SVG_EXTENT} ${SVG_EXTENT}`}
      style={{
        left: -SVG_HALF_EXTENT,
        top: -SVG_HALF_EXTENT,
        width: SVG_EXTENT,
        height: SVG_EXTENT,
      }}
      className={
        isHighlighter
          ? 'absolute overflow-visible pointer-events-none z-[32] mix-blend-multiply dark:mix-blend-screen'
          : 'absolute overflow-visible pointer-events-none z-[35]'
      }
    >
      {renderedStrokes.map((stroke) => {
        const isDefaultDarkInk = !isHighlighter && stroke.color === DEFAULT_INK_HEX;
        const isRemoteLive = stroke.id.startsWith('remote-live-');
        const resolvedOpacity =
          typeof stroke.opacity === 'number'
            ? stroke.opacity
            : isHighlighter
              ? 0.85
              : isRemoteLive
                ? 0.88
                : 0.94;

        const { variablePath, smoothPath } = getCachedStrokePath(stroke);

        // Variable-width polygon rendering for GoodNotes Fountain & Brush pens
        if (variablePath) {
          return (
            <path
              key={stroke.id}
              data-remote-live-stroke={isRemoteLive ? 'true' : undefined}
              d={variablePath}
              fill={isDefaultDarkInk ? 'currentColor' : stroke.color}
              fillRule="nonzero"
              stroke="none"
              opacity={resolvedOpacity}
              className={
                isDefaultDarkInk
                  ? 'text-ink-deep dark:text-ink-paper-light'
                  : undefined
              }
            />
          );
        }

        if (!smoothPath) return null;

        return (
          <path
            key={stroke.id}
            data-remote-live-stroke={isRemoteLive ? 'true' : undefined}
            d={smoothPath}
            fill="none"
            stroke={isDefaultDarkInk ? 'currentColor' : stroke.color}
            strokeWidth={stroke.size}
            strokeLinecap={isHighlighter ? 'butt' : 'round'}
            strokeLinejoin="round"
            opacity={resolvedOpacity}
            className={
              isDefaultDarkInk
                ? 'text-ink-deep dark:text-ink-paper-light'
                : undefined
            }
          />
        );
      })}

      {showEraser && eraserPreview && (
        <circle
          cx={eraserPreview.x}
          cy={eraserPreview.y}
          r={eraserPreview.radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.6}
          strokeDasharray="4 3"
          className="text-cinnabar/80 dark:text-cinnabar-soft"
        />
      )}

      {showHover && hoverPreview && (
        <circle
          cx={hoverPreview.x}
          cy={hoverPreview.y}
          r={Math.max(2.5, hoverPreview.radius)}
          fill={hoverPreview.isEraser ? 'none' : hoverPreview.color}
          fillOpacity={hoverPreview.isEraser ? 0 : 0.22}
          stroke={hoverPreview.isEraser ? 'currentColor' : hoverPreview.color}
          strokeWidth={1.4}
          strokeDasharray={hoverPreview.isEraser ? '3 3' : undefined}
          className={hoverPreview.isEraser ? 'text-cinnabar/80 dark:text-cinnabar-soft' : undefined}
        />
      )}
    </svg>
  );
});

FreehandInkLayer.displayName = 'FreehandInkLayer';

export default FreehandInkLayer;
