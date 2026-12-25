import type { FreehandStroke, MindMapNode, PenSettings, StrokePoint } from '../types';
import { estimateNodeBounds } from '../hooks/useMindMapLayout';

export const DEFAULT_PEN_SETTINGS: PenSettings = {
  style: 'fountain',
  size: 4,
  presets: [2, 4, 8],
  opacity: 0.94,
  pressureSensitivity: 0.65,
  tipSharpness: 0.6,
  stabilization: 0.35,
  autoStraightLine: true,
  scribbleToErase: true,
  highlighterOpacity: 0.45,
  highlighterSize: 22,
  highlighterAutoStraight: true,
};

const PEN_SETTINGS_STORAGE_KEY = 'nodes_goodnotes_pen_v1';

export function loadPenSettings(): PenSettings {
  try {
    const raw = window.localStorage.getItem(PEN_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_PEN_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PenSettings>;
    const presets: readonly [number, number, number] =
      Array.isArray(parsed.presets) && parsed.presets.length === 3
        ? [
            Math.max(1, Math.min(24, Number(parsed.presets[0]) || 2)),
            Math.max(1, Math.min(24, Number(parsed.presets[1]) || 4)),
            Math.max(1, Math.min(24, Number(parsed.presets[2]) || 8)),
          ]
        : DEFAULT_PEN_SETTINGS.presets;
    return {
      style:
        parsed.style === 'fountain' || parsed.style === 'ball' || parsed.style === 'brush'
          ? parsed.style
          : DEFAULT_PEN_SETTINGS.style,
      size: Math.max(1, Math.min(24, Number(parsed.size) || DEFAULT_PEN_SETTINGS.size)),
      presets,
      opacity: Math.max(0.15, Math.min(1, Number(parsed.opacity ?? DEFAULT_PEN_SETTINGS.opacity))),
      pressureSensitivity: Math.max(
        0,
        Math.min(1, Number(parsed.pressureSensitivity ?? DEFAULT_PEN_SETTINGS.pressureSensitivity)),
      ),
      tipSharpness: Math.max(
        0,
        Math.min(1, Number(parsed.tipSharpness ?? DEFAULT_PEN_SETTINGS.tipSharpness)),
      ),
      stabilization: Math.max(
        0,
        Math.min(1, Number(parsed.stabilization ?? DEFAULT_PEN_SETTINGS.stabilization)),
      ),
      autoStraightLine:
        typeof parsed.autoStraightLine === 'boolean'
          ? parsed.autoStraightLine
          : DEFAULT_PEN_SETTINGS.autoStraightLine,
      scribbleToErase:
        typeof parsed.scribbleToErase === 'boolean'
          ? parsed.scribbleToErase
          : DEFAULT_PEN_SETTINGS.scribbleToErase,
      highlighterOpacity: Math.max(
        0.15,
        Math.min(0.85, Number(parsed.highlighterOpacity ?? DEFAULT_PEN_SETTINGS.highlighterOpacity)),
      ),
      highlighterSize: Math.max(
        10,
        Math.min(44, Number(parsed.highlighterSize ?? DEFAULT_PEN_SETTINGS.highlighterSize)),
      ),
      highlighterAutoStraight:
        typeof parsed.highlighterAutoStraight === 'boolean'
          ? parsed.highlighterAutoStraight
          : DEFAULT_PEN_SETTINGS.highlighterAutoStraight,
    };
  } catch {
    return DEFAULT_PEN_SETTINGS;
  }
}

export function savePenSettings(settings: PenSettings): void {
  try {
    window.localStorage.setItem(PEN_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Exponential moving average point smoothing controlled by `stabilization` (0..1).
 */
export function stabilizeStrokePoint(
  prev: StrokePoint | undefined,
  raw: StrokePoint,
  stabilization: number,
): StrokePoint {
  if (!prev || stabilization <= 0.02) return raw;
  const alpha = Math.max(0.22, 1 - stabilization * 0.72);
  return {
    x: prev.x + (raw.x - prev.x) * alpha,
    y: prev.y + (raw.y - prev.y) * alpha,
    pressure: raw.pressure,
    tiltX: raw.tiltX,
    tiltY: raw.tiltY,
    t: raw.t,
  };
}

/**
 * Generates a closed variable-width SVG polygon path for GoodNotes-style Fountain & Brush pens
 * driven by Apple Pencil pressure, stroke velocity, tilt angle, and configurable tip sharpness.
 * Returns null if the stroke should be rendered with standard uniform SVG stroke (e.g., Ball / Highlighter).
 */
export function buildVariableWidthStrokePath(stroke: FreehandStroke): string | null {
  if (stroke.tool === 'highlighter') return null;
  if (stroke.isStraightLine) return null;
  const style = stroke.penStyle ?? 'ball';
  if (style === 'ball') return null;

  const pts = stroke.points;
  if (pts.length === 0) return '';

  const baseSize = Math.max(1, stroke.size);
  const sensitivity = Math.max(0, Math.min(1, stroke.pressureSensitivity ?? 0.65));
  const sharpness = Math.max(0, Math.min(1, stroke.tipSharpness ?? 0.6));

  if (pts.length === 1) {
    const p = pts[0];
    const r = Math.max(0.8, baseSize * 0.5);
    return `M ${(p.x - r).toFixed(1)} ${p.y.toFixed(1)} a ${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(r * 2).toFixed(1)} 0 a ${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-r * 2).toFixed(1)} 0 Z`;
  }

  // Compute cumulative arc length for clean start/end tapering
  const cumLen: number[] = [0];
  for (let i = 1; i < pts.length; i += 1) {
    const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    cumLen.push(cumLen[i - 1] + d);
  }
  const totalLen = cumLen[cumLen.length - 1] || 1;
  const taperLen = Math.min(totalLen * 0.28, baseSize * (3.2 + sharpness * 4.5));

  const radii: number[] = [];
  let smoothedR = baseSize * 0.5;

  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const hasRealPressure =
      typeof p.pressure === 'number' && p.pressure > 0 && p.pressure !== 0.5;

    // Velocity-based simulated pressure fallback (works great for mouse & fast strokes)
    let speedFactor = 0.55;
    if (i > 0) {
      const dist = Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
      const dt = Math.max(4, (p.t ?? i * 12) - (pts[i - 1].t ?? (i - 1) * 12));
      const velocity = dist / dt; // world px / ms
      speedFactor = Math.max(0.2, Math.min(1.0, 1 - velocity * 0.35));
    }

    const rawPressure = hasRealPressure
      ? Math.max(0.08, Math.min(1, p.pressure!))
      : speedFactor;

    // Tilt widens brush strokes naturally when Pencil is tilted
    const tiltMag =
      typeof p.tiltX === 'number' || typeof p.tiltY === 'number'
        ? Math.min(1, Math.hypot(p.tiltX ?? 0, p.tiltY ?? 0) / 70)
        : 0;
    const tiltBoost = style === 'brush' ? 1 + tiltMag * 0.45 : 1 + tiltMag * 0.14;

    const minRatio = style === 'brush' ? 0.22 : 0.42;
    const maxRatio = style === 'brush' ? 1.55 : 1.28;
    const pressureCurve = minRatio + (maxRatio - minRatio) * Math.pow(rawPressure, style === 'brush' ? 0.85 : 1.0);
    const modulated = 1 + (pressureCurve - 1) * sensitivity;

    // Start & end tip taper based on `tipSharpness`
    const distFromStart = cumLen[i];
    const distFromEnd = totalLen - cumLen[i];
    let taper = 1;
    if (sharpness > 0.05 && taperLen > 1) {
      const startFrac = Math.min(1, distFromStart / (taperLen * 0.65));
      const endFrac = Math.min(1, distFromEnd / taperLen);
      const minTip = Math.max(0.12, 1 - sharpness * 0.85);
      const startTaper = minTip + (1 - minTip) * Math.pow(startFrac, 0.7);
      const endTaper = minTip + (1 - minTip) * Math.pow(endFrac, 0.85);
      taper = Math.min(startTaper, endTaper);
    }

    const targetR = Math.max(0.45, baseSize * 0.5 * modulated * tiltBoost * taper);
    smoothedR = i === 0 ? targetR : smoothedR * 0.55 + targetR * 0.45;
    radii.push(smoothedR);
  }

  const leftPts: Array<{ x: number; y: number }> = [];
  const rightPts: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < pts.length; i += 1) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let dx = next.x - prev.x;
    let dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const nx = -dy;
    const ny = dx;
    const r = radii[i];
    leftPts.push({ x: pts[i].x + nx * r, y: pts[i].y + ny * r });
    rightPts.push({ x: pts[i].x - nx * r, y: pts[i].y - ny * r });
  }

  // Build smooth closed outline polygon
  const parts: string[] = [];
  parts.push(`M ${leftPts[0].x.toFixed(1)} ${leftPts[0].y.toFixed(1)}`);
  for (let i = 1; i < leftPts.length - 1; i += 1) {
    const mx = (leftPts[i].x + leftPts[i + 1].x) / 2;
    const my = (leftPts[i].y + leftPts[i + 1].y) / 2;
    parts.push(`Q ${leftPts[i].x.toFixed(1)} ${leftPts[i].y.toFixed(1)}, ${mx.toFixed(1)} ${my.toFixed(1)}`);
  }
  const lastL = leftPts[leftPts.length - 1];
  const lastP = pts[pts.length - 1];
  const lastR = rightPts[rightPts.length - 1];
  parts.push(`L ${lastL.x.toFixed(1)} ${lastL.y.toFixed(1)}`);
  // Rounded end cap
  parts.push(`Q ${lastP.x.toFixed(1)} ${lastP.y.toFixed(1)}, ${lastR.x.toFixed(1)} ${lastR.y.toFixed(1)}`);

  for (let i = rightPts.length - 2; i >= 1; i -= 1) {
    const mx = (rightPts[i].x + rightPts[i - 1].x) / 2;
    const my = (rightPts[i].y + rightPts[i - 1].y) / 2;
    parts.push(`Q ${rightPts[i].x.toFixed(1)} ${rightPts[i].y.toFixed(1)}, ${mx.toFixed(1)} ${my.toFixed(1)}`);
  }
  parts.push(`L ${rightPts[0].x.toFixed(1)} ${rightPts[0].y.toFixed(1)}`);
  parts.push(`Q ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}, ${leftPts[0].x.toFixed(1)} ${leftPts[0].y.toFixed(1)} Z`);

  return parts.join(' ');
}

/**
 * Checks whether a completed stroke looks like a GoodNotes "Scribble-to-Erase" zig-zag gesture
 * (rapid >= 4 direction reversals inside a compact horizontal/diagonal band overlapping existing strokes).
 * Tuned conservatively so fast Chinese handwriting never false-triggers.
 */
export function detectScribbleEraseStroke(
  candidate: FreehandStroke,
  existingStrokes: readonly FreehandStroke[],
): { readonly hitIds: readonly string[] } | null {
  if (candidate.isStraightLine) return null;
  const pts = candidate.points;
  if (pts.length < 14 || existingStrokes.length === 0) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let pathLen = 0;

  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) {
      pathLen += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
    }
  }

  const bboxW = maxX - minX;
  const bboxH = maxY - minY;
  const diag = Math.hypot(bboxW, bboxH);
  // Must have significant back-and-forth path density (at least 3.6x bounding diagonal!)
  if (diag < 28 || pathLen < diag * 3.6) return null;

  // Count distinct directional reversals along the dominant axis
  let reversals = 0;
  let lastSign = 0;
  const useX = bboxW >= bboxH;
  const stepThreshold = Math.max(8, (useX ? bboxW : bboxH) * 0.2);
  let anchor = useX ? pts[0].x : pts[0].y;

  for (let i = 1; i < pts.length; i += 1) {
    const coord = useX ? pts[i].x : pts[i].y;
    const delta = coord - anchor;
    if (Math.abs(delta) >= stepThreshold) {
      const sign = delta > 0 ? 1 : -1;
      if (lastSign !== 0 && sign !== lastSign) {
        reversals += 1;
      }
      lastSign = sign;
      anchor = coord;
    }
  }

  if (reversals < 4) return null;

  // Find existing strokes whose points intersect the scribble bounding box (padded slightly)
  const pad = 10;
  const hitIds: string[] = [];
  for (const s of existingStrokes) {
    const touches = s.points.some(
      (p) =>
        p.x >= minX - pad &&
        p.x <= maxX + pad &&
        p.y >= minY - pad &&
        p.y <= maxY + pad,
    );
    if (touches) hitIds.push(s.id);
  }

  return hitIds.length > 0 ? { hitIds } : null;
}

/**
 * Detects whether a completed stroke was drawn inside a mind-map node's card bounds,
 * so the stroke can automatically bind to that node and move with it.
 */
export function findAttachedNodeIdForStroke(
  stroke: FreehandStroke,
  nodes: readonly MindMapNode[],
): string | undefined {
  const pts = stroke.points;
  if (pts.length === 0 || nodes.length === 0) return undefined;

  let bestNodeId: string | undefined;
  let bestScore = 0;

  for (const node of nodes) {
    const bounds = estimateNodeBounds(node);
    const padX = 12;
    const padY = 10;
    const minX = node.x - bounds.width / 2 - padX;
    const maxX = node.x + bounds.width / 2 + padX;
    const minY = node.y - bounds.height / 2 - padY;
    const maxY = node.y + bounds.height / 2 + padY;

    let insideCount = 0;
    for (const p of pts) {
      if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY) {
        insideCount += 1;
      }
    }
    const ratio = insideCount / pts.length;
    // Bind if at least 55% of stroke points lie within the node (e.g., highlighting text or circling inside node)
    if (ratio >= 0.55 && ratio > bestScore) {
      bestScore = ratio;
      bestNodeId = node.id;
    }
  }

  return bestNodeId;
}

/**
 * Translates any ink strokes bound to moved nodes by their corresponding (dx, dy) delta.
 */
export function translateAttachedStrokesForNodeDeltas(
  strokes: readonly FreehandStroke[],
  nodeDeltas: ReadonlyMap<string, { readonly dx: number; readonly dy: number }>,
): readonly FreehandStroke[] {
  if (strokes.length === 0 || nodeDeltas.size === 0) return strokes;
  let anyChanged = false;
  const next = strokes.map((stroke) => {
    if (!stroke.attachedNodeId) return stroke;
    const delta = nodeDeltas.get(stroke.attachedNodeId);
    if (!delta || (Math.abs(delta.dx) < 0.01 && Math.abs(delta.dy) < 0.01)) {
      return stroke;
    }
    anyChanged = true;
    return {
      ...stroke,
      points: stroke.points.map((pt) => ({
        ...pt,
        x: pt.x + delta.dx,
        y: pt.y + delta.dy,
      })),
    };
  });
  return anyChanged ? next : strokes;
}

/**
 * Computes per-node (dx, dy) deltas between a previous node list and a next node list,
 * and translates all node-bound strokes accordingly.
 */
export function syncAttachedStrokesWithMovedNodes(
  prevNodes: readonly MindMapNode[],
  nextNodes: readonly MindMapNode[],
  strokes: readonly FreehandStroke[],
): readonly FreehandStroke[] {
  if (strokes.length === 0) return strokes;
  const prevMap = new Map(prevNodes.map((n) => [n.id, n]));
  const deltas = new Map<string, { readonly dx: number; readonly dy: number }>();
  for (const next of nextNodes) {
    const prev = prevMap.get(next.id);
    if (!prev) continue;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    if (Math.abs(dx) >= 0.01 || Math.abs(dy) >= 0.01) {
      deltas.set(next.id, { dx, dy });
    }
  }
  return translateAttachedStrokesForNodeDeltas(strokes, deltas);
}
