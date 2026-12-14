import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { SubjectIsland } from '../types';

export interface FlyingSkiffsLayerProps {
  readonly subjects: readonly SubjectIsland[];
  readonly className?: string;
}

interface Point2D {
  readonly x: number;
  readonly y: number;
}

interface SkywayRoute {
  readonly id: string;
  readonly p0: Point2D;
  readonly p1: Point2D;
  readonly p2: Point2D;
  readonly pathD: string;
}

interface SkiffAgent {
  readonly id: string;
  readonly route: SkywayRoute;
  readonly durationSec: number;
  readonly phaseOffset: number;
  readonly scale: number;
  readonly staticT: number;
  readonly staticReverse: boolean;
}

function evalQuadBezier(p0: Point2D, p1: Point2D, p2: Point2D, t: number): Point2D {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

function evalQuadTangent(p0: Point2D, p1: Point2D, p2: Point2D, t: number): Point2D {
  const mt = 1 - t;
  return {
    x: 2 * mt * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
    y: 2 * mt * (p1.y - p0.y) + 2 * t * (p2.y - p1.y),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Generates serene non-cluttered quadratic Bezier skyways connecting neighboring islands.
 */
function buildSkyways(
  subjects: readonly SubjectIsland[],
  width: number,
  height: number,
): readonly SkywayRoute[] {
  const count = subjects.length;
  if (count < 2 || width <= 0 || height <= 0) return [];

  const anchors: Point2D[] = subjects.map((s) => ({
    x: (s.position.x / 100) * width,
    y: (s.position.y / 100) * height - 10,
  }));

  // Build Prim's Minimum Spanning Tree so neighboring islands connect cleanly without clutter
  const inTree = new Set<number>([0]);
  const edges: { a: number; b: number; dist: number }[] = [];
  const edgeKeys = new Set<string>();

  const makeKey = (i: number, j: number) => (i < j ? `${i}-${j}` : `${j}-${i}`);

  while (inTree.size < count) {
    let bestA = -1;
    let bestB = -1;
    let bestDist = Infinity;

    for (const i of inTree) {
      for (let j = 0; j < count; j += 1) {
        if (inTree.has(j)) continue;
        const dx = anchors[i].x - anchors[j].x;
        const dy = anchors[i].y - anchors[j].y;
        const d = Math.hypot(dx, dy);
        if (d < bestDist) {
          bestDist = d;
          bestA = i;
          bestB = j;
        }
      }
    }

    if (bestA === -1 || bestB === -1) break;
    inTree.add(bestB);
    edges.push({ a: bestA, b: bestB, dist: bestDist });
    edgeKeys.add(makeKey(bestA, bestB));
  }

  // Add one scenic cross-route for 3..7 islands so the archipelago forms a poetic loop
  if (count >= 3 && count <= 7) {
    let scenicA = -1;
    let scenicB = -1;
    let bestScenicDist = Infinity;
    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        if (edgeKeys.has(makeKey(i, j))) continue;
        const d = Math.hypot(anchors[i].x - anchors[j].x, anchors[i].y - anchors[j].y);
        if (d > 110 && d < bestScenicDist) {
          bestScenicDist = d;
          scenicA = i;
          scenicB = j;
        }
      }
    }
    if (scenicA !== -1 && scenicB !== -1) {
      edges.push({ a: scenicA, b: scenicB, dist: bestScenicDist });
    }
  }

  // Keep at most 9 serene routes when many islands populate the sky
  const selectedEdges =
    edges.length > 9
      ? [...edges].sort((u, v) => u.dist - v.dist).slice(0, 9)
      : edges;

  return selectedEdges.map((edge, idx) => {
    const startRaw = anchors[edge.a];
    const endRaw = anchors[edge.b];
    const dx = endRaw.x - startRaw.x;
    const dy = endRaw.y - startRaw.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / dist;
    const uy = dy / dist;

    // Trim endpoints gracefully to each island's misty fringe
    const inset = Math.min(42, dist * 0.22);
    const p0: Point2D = {
      x: startRaw.x + ux * inset,
      y: startRaw.y + uy * inset,
    };
    const p2: Point2D = {
      x: endRaw.x - ux * inset,
      y: endRaw.y - uy * inset,
    };

    // Perpendicular arch biased gently skyward so skyways read like wind-borne silk
    let nx = -uy;
    let ny = ux;
    if (ny > 0.25 && idx % 3 !== 2) {
      nx = -nx;
      ny = -ny;
    } else if (idx % 2 === 1 && Math.abs(ny) <= 0.25) {
      nx = -nx;
      ny = -ny;
    }

    const archHeight = clamp(dist * 0.22, 28, 86);
    const midX = (p0.x + p2.x) * 0.5;
    const midY = (p0.y + p2.y) * 0.5;
    const p1: Point2D = {
      x: clamp(midX + nx * archHeight, 32, width - 32),
      y: clamp(midY + ny * archHeight - 10, 26, height - 28),
    };

    const pathD = `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} Q ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;

    return {
      id: `skyway-${subjects[edge.a].id}-${subjects[edge.b].id}`,
      p0,
      p1,
      p2,
      pathD,
    };
  });
}

function buildSkiffAgents(routes: readonly SkywayRoute[]): readonly SkiffAgent[] {
  if (routes.length === 0) return [];
  const agents: SkiffAgent[] = [];

  routes.forEach((route, idx) => {
    // Primary flying skiff for this skyway
    agents.push({
      id: `${route.id}-a`,
      route,
      durationSec: 12.5 + (idx % 4) * 2.1,
      phaseOffset: (idx * 0.43) % 2,
      scale: idx % 3 === 0 ? 1.05 : 0.92,
      staticT: idx % 2 === 0 ? 0.36 : 0.62,
      staticReverse: idx % 2 === 1,
    });

    // When only 1–2 skyways exist, add a companion counter-gliding skiff so the sky feels alive
    if (routes.length <= 2) {
      agents.push({
        id: `${route.id}-b`,
        route,
        durationSec: 15.2 + idx * 1.8,
        phaseOffset: (idx * 0.43 + 1.05) % 2,
        scale: 0.84,
        staticT: 0.68,
        staticReverse: true,
      });
    }
  });

  return agents;
}

export const FlyingSkiffsLayer: React.FC<FlyingSkiffsLayerProps> = React.memo(
  ({ subjects, className = '' }) => {
    const uid = useId().replace(/:/g, '');
    const containerRef = useRef<HTMLDivElement | null>(null);
    const skiffRefs = useRef<(SVGGElement | null)[]>([]);
    const wakeRefs = useRef<(SVGPathElement | null)[]>([]);

    const [dimensions, setDimensions] = useState<{ readonly width: number; readonly height: number }>({
      width: 1200,
      height: 760,
    });

    const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
      if (typeof window === 'undefined') return false;
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    });

    useEffect(() => {
      if (typeof window === 'undefined') return undefined;
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const handleChange = () => setReducedMotion(mq.matches);
      handleChange();
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }, []);

    useEffect(() => {
      const el = containerRef.current;
      if (!el || typeof ResizeObserver === 'undefined') return undefined;

      const updateSize = () => {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setDimensions((prev) =>
            Math.abs(prev.width - rect.width) < 2 && Math.abs(prev.height - rect.height) < 2
              ? prev
              : { width: Math.round(rect.width), height: Math.round(rect.height) },
          );
        }
      };

      updateSize();
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }, []);

    const routes = useMemo(
      () => buildSkyways(subjects, dimensions.width, dimensions.height),
      [subjects, dimensions.width, dimensions.height],
    );

    const agents = useMemo(() => buildSkiffAgents(routes), [routes]);

    useEffect(() => {
      if (agents.length === 0) return undefined;

      const applySkiffPose = (
        index: number,
        agent: SkiffAgent,
        t: number,
        reversing: boolean,
        opacityOverride?: number,
      ) => {
        const skiffEl = skiffRefs.current[index];
        const wakeEl = wakeRefs.current[index];
        const { p0, p1, p2 } = agent.route;

        const pos = evalQuadBezier(p0, p1, p2, t);
        const rawTan = evalQuadTangent(p0, p1, p2, t);
        const tx = reversing ? -rawTan.x : rawTan.x;
        const ty = reversing ? -rawTan.y : rawTan.y;
        const angleDeg = (Math.atan2(ty, tx) * 180) / Math.PI;
        const flipY = tx < 0 ? -1 : 1;

        const edgeFade =
          typeof opacityOverride === 'number'
            ? opacityOverride
            : clamp(Math.min(t / 0.09, (1 - t) / 0.09), 0, 1);

        if (skiffEl) {
          skiffEl.setAttribute(
            'transform',
            `translate(${pos.x.toFixed(2)} ${pos.y.toFixed(2)}) rotate(${angleDeg.toFixed(2)}) scale(${agent.scale} ${(agent.scale * flipY).toFixed(2)})`,
          );
          skiffEl.setAttribute('opacity', (0.88 * edgeFade).toFixed(3));
        }

        if (wakeEl) {
          const dir = reversing ? -1 : 1;
          const t1 = clamp(t - dir * 0.022, 0, 1);
          const t2 = clamp(t - dir * 0.064, 0, 1);
          const t3 = clamp(t - dir * 0.115, 0, 1);
          const q1 = evalQuadBezier(p0, p1, p2, t1);
          const q2 = evalQuadBezier(p0, p1, p2, t2);
          const q3 = evalQuadBezier(p0, p1, p2, t3);

          wakeEl.setAttribute(
            'd',
            `M ${q1.x.toFixed(1)} ${q1.y.toFixed(1)} Q ${q2.x.toFixed(1)} ${q2.y.toFixed(1)} ${q3.x.toFixed(1)} ${q3.y.toFixed(1)}`,
          );
          wakeEl.setAttribute('opacity', (0.42 * edgeFade).toFixed(3));
        }
      };

      if (reducedMotion) {
        agents.forEach((agent, idx) => {
          applySkiffPose(idx, agent, agent.staticT, agent.staticReverse, 0.85);
        });
        return undefined;
      }

      let rafId = 0;
      const startTime = performance.now();

      const tick = (now: number) => {
        const elapsedSec = (now - startTime) * 0.001;

        for (let i = 0; i < agents.length; i += 1) {
          const agent = agents[i];
          const cycle = (elapsedSec / agent.durationSec + agent.phaseOffset) % 2;
          const reversing = cycle >= 1;
          const u = reversing ? 2 - cycle : cycle;
          // Gentle cosine deceleration as each skiff approaches and leaves an island mist
          const t = 0.5 - 0.5 * Math.cos(u * Math.PI);
          applySkiffPose(i, agent, t, reversing);
        }

        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
      return () => {
        window.cancelAnimationFrame(rafId);
      };
    }, [agents, reducedMotion]);

    if (subjects.length < 2) {
      return null;
    }

    const wakeGradId = `${uid}-wake`;

    return (
      <div
        ref={containerRef}
        aria-hidden="true"
        className={`absolute inset-0 pointer-events-none overflow-hidden ${className}`.trim()}
      >
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full"
        >
          <defs>
            <linearGradient id={wakeGradId} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" style={{ stopColor: 'var(--ink-wash)' }} stopOpacity="0.45" />
              <stop offset="100%" style={{ stopColor: 'var(--ink-mist)' }} stopOpacity="0.06" />
            </linearGradient>
          </defs>

          {/* Subtle dashed ink skyway arcs connecting neighboring floating islands */}
          <g>
            {routes.map((route) => (
              <path
                key={route.id}
                d={route.pathD}
                stroke="var(--ink-mist)"
                strokeWidth="1.15"
                strokeDasharray="3 8"
                strokeLinecap="round"
                opacity="0.28"
              />
            ))}
          </g>

          {/* Delicate translucent ink-mist wake lines updated via ref */}
          <g>
            {agents.map((agent, idx) => (
              <path
                key={`${agent.id}-wake`}
                ref={(node) => {
                  wakeRefs.current[idx] = node;
                }}
                d=""
                stroke={`url(#${wakeGradId})`}
                strokeWidth="2.4"
                strokeLinecap="round"
                opacity="0"
              />
            ))}
          </g>

          {/* Traditional ink-wash flying skiffs (飛舟) positioned directly via SVG transform */}
          <g>
            {agents.map((agent, idx) => (
              <g
                key={agent.id}
                ref={(node) => {
                  skiffRefs.current[idx] = node;
                }}
                opacity="0"
              >
                {/* Soft cloud cushion cradling the skiff hull */}
                <ellipse
                  cx="-1"
                  cy="4.2"
                  rx="11"
                  ry="2.6"
                  fill="var(--xuan-elevated)"
                  opacity="0.58"
                />
                {/* Graceful upturned traditional sampan boat hull facing +x */}
                <path
                  d="M -13 -1.2 Q -6 3.6 3 3.4 Q 10.5 3.1 14.5 -2.6 Q 9.5 0.6 2 0.8 Q -6 0.8 -13 -1.2 Z"
                  fill="var(--ink-deep)"
                />
                {/* Arched bamboo canopy (烏篷) */}
                <path
                  d="M -6.5 0.5 Q -1.5 -5.2 4.5 0.5 Z"
                  fill="var(--ink-wash)"
                  opacity="0.9"
                />
                {/* Slender mast & billowing mineral-cyan spirit sail */}
                <path
                  d="M 4.5 0.4 L 4.5 -9.5"
                  stroke="var(--ink-deep)"
                  strokeWidth="1"
                  strokeLinecap="round"
                />
                <path
                  d="M 4.5 -9.2 Q 9.2 -5.8 5.2 -1.6 Q 6.4 -5.4 4.5 -9.2 Z"
                  fill="var(--mineral-cyan)"
                  opacity="0.82"
                />
                {/* Tiny warm lantern dot at the prow */}
                <circle cx="9.6" cy="-1.2" r="1.25" fill="var(--gold-radiant)" opacity="0.92" />
              </g>
            ))}
          </g>
        </svg>
      </div>
    );
  },
);

FlyingSkiffsLayer.displayName = 'FlyingSkiffsLayer';

export default FlyingSkiffsLayer;
