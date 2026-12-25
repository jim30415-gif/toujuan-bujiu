import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GripVertical, X } from 'lucide-react';
import { APP_COPY, INK_TEXT_COLORS } from '../data/mockData';
import {
  getBranchBezierPath,
  getRelationCurveGeometry,
  type RelationEndpoint,
} from '../hooks/useMindMapLayout';
import type { CanvasImageItem, MindMapNode, MindMapRelation } from '../types';

export interface RelationEdgeLayerProps {
  readonly nodes: readonly MindMapNode[];
  readonly images?: readonly CanvasImageItem[];
  readonly relations: readonly MindMapRelation[];
  readonly zoom: number;
  readonly selectedNodeId: string | null;
  readonly selectedNodeIds?: readonly string[];
  readonly selectedRelationId: string | null;
  readonly editingRelationId: string | null;
  readonly interactive: boolean;
  readonly onSelectRelation: (relationId: string | null) => void;
  readonly onStartEditRelation: (relationId: string) => void;
  readonly onUpdateRelationLabel: (relationId: string, nextLabel: string) => void;
  readonly onFinishEditRelation: () => void;
  readonly onTypingRelationActivity?: (relationId: string) => void;
  readonly onDeleteRelation: (relationId: string) => void;
  readonly onRelationTransformStart?: () => void;
  readonly onUpdateRelationControl?: (
    relationId: string,
    controlOffsetX: number,
    controlOffsetY: number,
  ) => void;
  readonly onResetRelationControl?: (relationId: string) => void;
  readonly onUpdateRelationLabelOffset?: (
    relationId: string,
    labelOffsetX: number,
    labelOffsetY: number,
  ) => void;
  readonly onRelationTransformEnd?: (changed: boolean) => void;
}

const DEFAULT_INK_HEX = INK_TEXT_COLORS[0].hex;
const LEGACY_INK_HEX = '#1E1D1B';
const SVG_HALF_EXTENT = 3000;
const SVG_EXTENT = SVG_HALF_EXTENT * 2;
const DRAG_THRESHOLD_PX = 4;

function isDefaultInkColor(color: string): boolean {
  const upper = color.toUpperCase();
  return upper === DEFAULT_INK_HEX.toUpperCase() || upper === LEGACY_INK_HEX;
}

interface ActiveRelationDrag {
  readonly kind: 'curve' | 'label';
  readonly relationId: string;
  readonly pointerId: number;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly originX: number;
  readonly originY: number;
  moved: boolean;
}

export const RelationEdgeLayer: React.FC<RelationEdgeLayerProps> = ({
  nodes,
  images = [],
  relations,
  zoom,
  selectedNodeId,
  selectedNodeIds,
  selectedRelationId,
  editingRelationId,
  interactive,
  onSelectRelation,
  onStartEditRelation,
  onUpdateRelationLabel,
  onFinishEditRelation,
  onTypingRelationActivity,
  onDeleteRelation,
  onRelationTransformStart,
  onUpdateRelationControl,
  onResetRelationControl,
  onUpdateRelationLabelOffset,
  onRelationTransformEnd,
}) => {
  const [draftLabel, setDraftLabel] = useState('');
  const [hoveredRelationId, setHoveredRelationId] = useState<string | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const prevEditingIdRef = useRef<string | null>(null);
  const draftLabelRef = useRef('');
  const committedRelationIdRef = useRef<string | null>(null);
  const canceledByEscapeRef = useRef(false);
  const onUpdateRelationLabelRef = useRef(onUpdateRelationLabel);
  onUpdateRelationLabelRef.current = onUpdateRelationLabel;
  const dragRef = useRef<ActiveRelationDrag | null>(null);
  const pendingSelectRef = useRef<{
    readonly relationId: string;
    readonly pointerId: number;
    readonly startClientX: number;
    readonly startClientY: number;
    moved: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef<number>(0);

  const nodeMap = useMemo(() => {
    const map = new Map<string, MindMapNode>();
    nodes.forEach((node) => map.set(node.id, node));
    return map;
  }, [nodes]);

  const endpointMap = useMemo(() => {
    const map = new Map<string, { readonly endpoint: RelationEndpoint; readonly isImage: boolean }>();
    nodes.forEach((node) => {
      map.set(node.id, {
        endpoint: { x: node.x, y: node.y },
        isImage: false,
      });
    });
    images.forEach((img) => {
      // CanvasImageFrame renders figure top-left at (img.x, img.y) with width = img.width + 24, height ≈ img.height + 52
      const halfW = (img.width + 24) / 2;
      const halfH = (img.height + 52) / 2;
      map.set(img.id, {
        endpoint: {
          x: img.x + halfW,
          y: img.y + halfH,
          halfW,
          halfH,
          clipToBorder: true,
        },
        isImage: true,
      });
    });
    return map;
  }, [nodes, images]);

  const selectedNodeSet = useMemo(() => {
    const set = new Set<string>(selectedNodeIds ?? []);
    if (selectedNodeId) set.add(selectedNodeId);
    return set;
  }, [selectedNodeId, selectedNodeIds]);

  const editingRelation = useMemo(
    () => relations.find((r) => r.id === editingRelationId) ?? null,
    [relations, editingRelationId],
  );

  useEffect(() => {
    const prevId = prevEditingIdRef.current;
    const nextId = editingRelation?.id ?? null;

    if (prevId && prevId !== nextId) {
      if (!canceledByEscapeRef.current && committedRelationIdRef.current !== prevId) {
        committedRelationIdRef.current = prevId;
        const trimmed = draftLabelRef.current.trim();
        onUpdateRelationLabelRef.current(prevId, trimmed || APP_COPY.defaultRelationLabel);
      }
    }

    if (!editingRelation) {
      prevEditingIdRef.current = null;
      return;
    }
    if (prevId === editingRelation.id) return;
    prevEditingIdRef.current = editingRelation.id;
    committedRelationIdRef.current = null;
    canceledByEscapeRef.current = false;
    const isPlaceholder = editingRelation.label === APP_COPY.defaultRelationLabel;
    const initial = isPlaceholder ? '' : editingRelation.label;
    draftLabelRef.current = initial;
    setDraftLabel(initial);
    const frameId = window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      try {
        const end = el.value.length;
        el.setSelectionRange(end, end);
      } catch {
        // Ignore selection errors on unsupported input types
      }
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [editingRelation]);

  const branchEdges = useMemo(() => {
    const result: {
      readonly id: string;
      readonly path: string;
      readonly isHighlighted: boolean;
      readonly childX: number;
      readonly childY: number;
    }[] = [];

    nodes.forEach((child) => {
      if (!child.parentId) return;
      const parent = nodeMap.get(child.parentId);
      if (!parent) return;
      result.push({
        id: `edge-${parent.id}-${child.id}`,
        path: getBranchBezierPath(parent, child),
        isHighlighted: selectedNodeSet.has(child.id) || selectedNodeSet.has(parent.id),
        childX: child.x,
        childY: child.y,
      });
    });

    return result;
  }, [nodes, nodeMap, selectedNodeSet]);

  const relationGeometries = useMemo(() => {
    return relations
      .map((relation) => {
        const sourceEntry = endpointMap.get(relation.sourceId);
        const targetEntry = endpointMap.get(relation.targetId);
        if (!sourceEntry || !targetEntry) return null;
        const geom = getRelationCurveGeometry(
          sourceEntry.endpoint,
          targetEntry.endpoint,
          relation.curveOffset,
          relation,
        );
        // Tangent at t=0.5 of any quadratic Bezier equals (endPt - startPt)
        const angleDeg =
          (Math.atan2(geom.endY - geom.startY, geom.endX - geom.startX) * 180) / Math.PI;
        const labelDistFromMid = Math.hypot(geom.labelX - geom.midX, geom.labelY - geom.midY);
        return {
          relation,
          geom,
          angleDeg,
          labelDistFromMid,
          sourceIsImage: sourceEntry.isImage,
          targetIsImage: targetEntry.isImage,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [relations, endpointMap]);

  const commitDraft = (relationId: string) => {
    if (canceledByEscapeRef.current || committedRelationIdRef.current === relationId) return;
    committedRelationIdRef.current = relationId;
    const latestValue = inputRef.current?.value ?? draftLabelRef.current;
    draftLabelRef.current = latestValue;
    const trimmed = latestValue.trim();
    onUpdateRelationLabel(relationId, trimmed || APP_COPY.defaultRelationLabel);
    onFinishEditRelation();
  };

  // ===========================================================================
  // 1:1 Pointer Drag Handlers for Curve Control Point & Independent Label Pill
  // ===========================================================================
  const beginDrag = (
    event: React.PointerEvent<Element>,
    kind: 'curve' | 'label',
    relationId: string,
    originX: number,
    originY: number,
  ) => {
    if (!interactive) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.stopPropagation();

    try {
      (event.currentTarget as Element & { setPointerCapture?: (id: number) => void })
        .setPointerCapture?.(event.pointerId);
    } catch {
      // Ignore pointer capture errors on synthetic events
    }

    onSelectRelation(relationId);
    onRelationTransformStart?.();

    dragRef.current = {
      kind,
      relationId,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      originX,
      originY,
      moved: false,
    };
  };

  const moveDrag = (event: React.PointerEvent<Element>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.stopPropagation();

    const dxScreen = event.clientX - drag.startClientX;
    const dyScreen = event.clientY - drag.startClientY;

    if (!drag.moved) {
      if (Math.hypot(dxScreen, dyScreen) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      setDraggingKey(`${drag.kind}:${drag.relationId}`);
    }

    const safeZoom = Math.max(0.2, zoom || 1);
    const dxWorld = dxScreen / safeZoom;
    const dyWorld = dyScreen / safeZoom;

    if (drag.kind === 'curve') {
      // Moving midpoint B(0.5) by (dxWorld, dyWorld) shifts Bezier control point C by 2x
      onUpdateRelationControl?.(
        drag.relationId,
        Math.round(drag.originX + dxWorld * 2),
        Math.round(drag.originY + dyWorld * 2),
      );
    } else {
      onUpdateRelationLabelOffset?.(
        drag.relationId,
        Math.round(drag.originX + dxWorld),
        Math.round(drag.originY + dyWorld),
      );
    }
  };

  const endDrag = (event: React.PointerEvent<Element>, onShortClick?: () => void) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.stopPropagation();

    const didMove = drag.moved;
    dragRef.current = null;
    setDraggingKey(null);

    try {
      const target = event.currentTarget as Element & {
        hasPointerCapture?: (id: number) => boolean;
        releasePointerCapture?: (id: number) => void;
      };
      if (target.hasPointerCapture?.(event.pointerId)) {
        target.releasePointerCapture?.(event.pointerId);
      }
    } catch {
      // Ignore release mismatch
    }

    onRelationTransformEnd?.(didMove);

    if (didMove) {
      suppressNextClickRef.current = performance.now() + 180;
    } else if (onShortClick) {
      onShortClick();
    }
  };

  return (
    <>
      {/* SVG Branch & Cross-Branch Relation Curves */}
      <svg
        width={SVG_EXTENT}
        height={SVG_EXTENT}
        viewBox={`${-SVG_HALF_EXTENT} ${-SVG_HALF_EXTENT} ${SVG_EXTENT} ${SVG_EXTENT}`}
        style={{
          left: -SVG_HALF_EXTENT,
          top: -SVG_HALF_EXTENT,
          width: SVG_EXTENT,
          height: SVG_EXTENT,
        }}
        className="absolute overflow-visible pointer-events-none z-[12]"
      >
        {/* Parent-to-child smooth Nodes connector curves */}
        {branchEdges.map((edge) => (
          <g key={edge.id}>
            {edge.isHighlighted && (
              <path
                d={edge.path}
                fill="none"
                stroke="currentColor"
                strokeWidth={5.5}
                strokeLinecap="round"
                className="text-rootStroke/25 dark:text-rootStroke/20"
              />
            )}
            <path
              d={edge.path}
              fill="none"
              stroke="currentColor"
              strokeWidth={edge.isHighlighted ? 2.4 : 1.9}
              strokeLinecap="round"
              className={
                edge.isHighlighted
                  ? 'text-rootStroke dark:text-gold-radiant'
                  : 'text-borderStrong dark:text-night-border'
              }
            />
          </g>
        ))}

        {/* Cross-branch & image-to-node curved dashed relation arcs with draggable curve path & midpoint bend handle */}
        {relationGeometries.map(
          ({ relation, geom, angleDeg, labelDistFromMid, sourceIsImage, targetIsImage }) => {
            const isSelected =
              selectedRelationId === relation.id || editingRelationId === relation.id;
            const isHovered = hoveredRelationId === relation.id;
            const isDraggingCurve = draggingKey === `curve:${relation.id}`;
            const useThemeInk = isDefaultInkColor(relation.color);
            const strokeColor = useThemeInk ? 'currentColor' : relation.color;
            const showBendHandle = interactive && (isSelected || isHovered || isDraggingCurve);

            return (
              <g
                key={relation.id}
                className={useThemeInk ? 'text-ink dark:text-ink-paper-light' : undefined}
                onPointerEnter={() => setHoveredRelationId(relation.id)}
                onPointerLeave={() => {
                  if (!isDraggingCurve) {
                    setHoveredRelationId((prev) => (prev === relation.id ? null : prev));
                  }
                }}
              >
                {/* Whisper-thin dotted leader line when label has been dragged far from its curve */}
                {labelDistFromMid > 46 && (
                  <line
                    x1={geom.midX}
                    y1={geom.midY}
                    x2={geom.labelX}
                    y2={geom.labelY}
                    stroke={strokeColor}
                    strokeWidth={1.15}
                    strokeDasharray="3 4"
                    opacity={isSelected || isHovered ? 0.52 : 0.28}
                  />
                )}

                {/* Wide invisible hit target: click to select; once selected, drag to bend/reposition */}
                {interactive && (
                  <path
                    d={geom.path}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={22}
                    className={
                      isDraggingCurve
                        ? 'pointer-events-auto cursor-grabbing'
                        : isSelected
                          ? 'pointer-events-auto cursor-grab'
                          : 'pointer-events-auto cursor-pointer'
                    }
                    onPointerDown={(e) => {
                      if (!isSelected) {
                        pendingSelectRef.current = {
                          relationId: relation.id,
                          pointerId: e.pointerId,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          moved: false,
                        };
                        return;
                      }
                      beginDrag(e, 'curve', relation.id, geom.controlOffsetX, geom.controlOffsetY);
                    }}
                    onPointerMove={(e) => {
                      const pending = pendingSelectRef.current;
                      if (pending && pending.pointerId === e.pointerId && !pending.moved) {
                        if (
                          Math.hypot(
                            e.clientX - pending.startClientX,
                            e.clientY - pending.startClientY,
                          ) >= 6
                        ) {
                          pending.moved = true;
                        }
                      }
                      moveDrag(e);
                    }}
                    onPointerUp={(e) => {
                      const pending = pendingSelectRef.current;
                      if (pending && pending.pointerId === e.pointerId) {
                        pendingSelectRef.current = null;
                        if (!pending.moved) {
                          e.stopPropagation();
                          onSelectRelation(relation.id);
                        }
                        return;
                      }
                      endDrag(e);
                    }}
                    onPointerCancel={(e) => {
                      if (pendingSelectRef.current?.pointerId === e.pointerId) {
                        pendingSelectRef.current = null;
                      }
                      endDrag(e);
                    }}
                    onClick={(e) => e.stopPropagation()}
                  />
                )}

                {/* Subtle glow behind selected or actively dragged relation curve */}
                {(isSelected || isDraggingCurve) && (
                  <path
                    d={geom.path}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={6}
                    strokeLinecap="round"
                    opacity={0.2}
                  />
                )}

                {/* Clean dashed relation arc */}
                <path
                  d={geom.path}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isSelected || isDraggingCurve ? 2.5 : 2}
                  strokeDasharray="7 5"
                  strokeLinecap="round"
                  opacity={isSelected || isDraggingCurve ? 0.98 : 0.85}
                />

                {/* Crisp border anchor beads where a relation connects to an image card */}
                {sourceIsImage && (
                  <circle
                    cx={geom.startX}
                    cy={geom.startY}
                    r={4}
                    fill={strokeColor}
                    stroke="var(--nodes-surface)"
                    strokeWidth={1.6}
                    opacity={0.95}
                  />
                )}
                {targetIsImage && (
                  <circle
                    cx={geom.endX}
                    cy={geom.endY}
                    r={4}
                    fill={strokeColor}
                    stroke="var(--nodes-surface)"
                    strokeWidth={1.6}
                    opacity={0.95}
                  />
                )}

                {/* Directional arrowhead anchored right at curve midpoint */}
                <g
                  transform={`translate(${geom.midX.toFixed(1)}, ${geom.midY.toFixed(1)}) rotate(${angleDeg.toFixed(1)})`}
                >
                  <path
                    d="M -6 -4.5 L 5 0 L -6 4.5 L -3.5 0 Z"
                    fill={strokeColor}
                    opacity={showBendHandle ? 0.4 : 0.95}
                  />
                </g>

              {/* Tactile Midpoint Bend Handle — drag to freely curve/reposition the arc; double-click to reset */}
              {showBendHandle && (
                <g
                  transform={`translate(${geom.midX.toFixed(1)}, ${geom.midY.toFixed(1)})`}
                  className={
                    isDraggingCurve
                      ? 'pointer-events-auto cursor-grabbing'
                      : 'pointer-events-auto cursor-grab'
                  }
                  onPointerDown={(e) =>
                    beginDrag(e, 'curve', relation.id, geom.controlOffsetX, geom.controlOffsetY)
                  }
                  onPointerMove={moveDrag}
                  onPointerUp={(e) => endDrag(e)}
                  onPointerCancel={(e) => endDrag(e)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onResetRelationControl?.(relation.id);
                  }}
                >
                  <title>拖曳調整關聯線位置與弧度（雙擊復位）</title>
                  <circle r={13} fill="transparent" />
                  <circle
                    r={isDraggingCurve ? 7.5 : 6.2}
                    fill="var(--nodes-surface)"
                    stroke={strokeColor}
                    strokeWidth={2.2}
                  />
                  <circle r={2.3} fill={strokeColor} />
                </g>
              )}
            </g>
          );
        })}
      </svg>

      {/* Interactive Independently Draggable Relation Labels */}
      <div className="absolute left-0 top-0 pointer-events-none z-[26]">
        {relationGeometries.map(({ relation, geom }) => {
          const isEditing = editingRelationId === relation.id;
          const isSelected = selectedRelationId === relation.id;
          const isDraggingLabel = draggingKey === `label:${relation.id}`;
          const isPlaceholder =
            !relation.label || relation.label === APP_COPY.defaultRelationLabel;
          const useThemeInk = isDefaultInkColor(relation.color);

          return (
            <div
              key={`rel-label-${relation.id}`}
              data-relation-label-id={relation.id}
              style={{
                transform: `translate3d(${geom.labelX}px, ${geom.labelY}px, 0) translate(-50%, -50%)`,
              }}
              className={`absolute left-0 top-0 ${interactive ? 'pointer-events-auto' : 'pointer-events-none'}`}
              onPointerEnter={() => setHoveredRelationId(relation.id)}
              onPointerLeave={() => {
                if (!isDraggingLabel) {
                  setHoveredRelationId((prev) => (prev === relation.id ? null : prev));
                }
              }}
              onPointerDown={(e) => {
                if (isEditing) {
                  e.stopPropagation();
                  return;
                }
                const target = e.target as HTMLElement | null;
                if (target?.closest('[data-relation-delete="true"]')) {
                  e.stopPropagation();
                  return;
                }
                // Anti-misclick: if NOT selected yet, let canvas handle any drag/pan smoothly;
                // only record a pending tap so a clean tap selects without dragging or opening editor.
                if (!isSelected) {
                  pendingSelectRef.current = {
                    relationId: relation.id,
                    pointerId: e.pointerId,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    moved: false,
                  };
                  return;
                }
                beginDrag(e, 'label', relation.id, geom.labelOffsetX, geom.labelOffsetY);
              }}
              onPointerMove={(e) => {
                if (isEditing) return;
                const pending = pendingSelectRef.current;
                if (pending && pending.pointerId === e.pointerId && !pending.moved) {
                  if (
                    Math.hypot(
                      e.clientX - pending.startClientX,
                      e.clientY - pending.startClientY,
                    ) >= 6
                  ) {
                    pending.moved = true;
                  }
                }
                moveDrag(e);
              }}
              onPointerUp={(e) => {
                if (isEditing) return;
                const pending = pendingSelectRef.current;
                if (pending && pending.pointerId === e.pointerId) {
                  pendingSelectRef.current = null;
                  if (!pending.moved) {
                    e.stopPropagation();
                    onSelectRelation(relation.id);
                  }
                  return;
                }
                endDrag(e, () => {
                  onSelectRelation(relation.id);
                  onStartEditRelation(relation.id);
                });
              }}
              onPointerCancel={(e) => {
                if (pendingSelectRef.current?.pointerId === e.pointerId) {
                  pendingSelectRef.current = null;
                }
                if (!isEditing) endDrag(e);
              }}
              onDoubleClick={(e) => {
                if (!interactive || isEditing) return;
                e.stopPropagation();
                onSelectRelation(relation.id);
                onStartEditRelation(relation.id);
              }}
            >
              <div
                className={`group relative flex items-center gap-1 rounded-full px-2.5 py-1 border backdrop-blur-sm transition-[border-color,box-shadow,background-color] duration-150 ${
                  isSelected || isEditing || isDraggingLabel
                    ? 'bg-surface dark:bg-night-elevated border-rootStroke shadow-nodes-pill ring-2 ring-rootStroke/25'
                    : 'bg-surface/95 dark:bg-night-slate/95 border-line dark:border-night-border shadow-xuan-whisper hover:border-borderStrong dark:hover:border-ink-mist/60'
                } ${
                  isEditing
                    ? ''
                    : isDraggingLabel
                      ? 'cursor-grabbing'
                      : isSelected
                        ? 'cursor-grab'
                        : 'cursor-pointer'
                }`}
              >
                {!isEditing && interactive && (
                  <GripVertical
                    aria-hidden="true"
                    className="w-3 h-3 shrink-0 text-muted-soft/75 group-hover:text-muted dark:group-hover:text-ink-paper-light/80 transition-colors duration-150"
                  />
                )}

                {isEditing ? (
                  <input
                    ref={inputRef}
                    type="text"
                    data-relation-editor="true"
                    enterKeyHint="done"
                    value={draftLabel}
                    placeholder={APP_COPY.defaultRelationLabel}
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      const next = e.target.value;
                      draftLabelRef.current = next;
                      setDraftLabel(next);
                      onTypingRelationActivity?.(relation.id);
                    }}
                    onCompositionUpdate={(e) => {
                      draftLabelRef.current = e.currentTarget.value;
                      onTypingRelationActivity?.(relation.id);
                    }}
                    onCompositionEnd={(e) => {
                      const next = e.currentTarget.value;
                      draftLabelRef.current = next;
                      setDraftLabel(next);
                      onTypingRelationActivity?.(relation.id);
                    }}
                    onBlur={() => commitDraft(relation.id)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') {
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                        e.preventDefault();
                        commitDraft(relation.id);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        canceledByEscapeRef.current = true;
                        committedRelationIdRef.current = relation.id;
                        onFinishEditRelation();
                      }
                    }}
                    className="text-sm bg-transparent outline-none text-center min-w-[112px] max-w-[220px] text-ink dark:text-ink-paper-light placeholder:text-muted-soft"
                    aria-label="編輯關聯說明"
                  />
                ) : (
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      if (performance.now() < suppressNextClickRef.current) return;
                    }}
                    style={
                      !isPlaceholder && !useThemeInk
                        ? { color: relation.color }
                        : undefined
                    }
                    className={`text-xs font-medium leading-snug whitespace-nowrap max-w-[230px] truncate pr-0.5 select-none ${
                      isPlaceholder
                        ? 'text-muted-soft dark:text-ink-mist'
                        : useThemeInk
                          ? 'text-ink dark:text-ink-paper-light'
                          : ''
                    }`}
                    title="點擊編輯文字，按住拖曳可自由移動說明位置"
                  >
                    {relation.label || APP_COPY.defaultRelationLabel}
                  </span>
                )}

                {/* Floating delete button on corner so resting pill stays cleanly centered */}
                {interactive && !isEditing && (
                  <button
                    type="button"
                    data-relation-delete="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteRelation(relation.id);
                    }}
                    aria-label="刪除此關聯線"
                    title="刪除此關聯線"
                    className={`absolute -top-2 -right-2 w-5 h-5 rounded-full flex items-center justify-center bg-surface dark:bg-night-elevated border border-line dark:border-night-border text-muted hover:text-surface hover:bg-danger dark:hover:bg-danger-soft shadow-sm transition-[opacity,background-color,color] duration-150 tactile-press ${
                      isSelected
                        ? 'opacity-100 pointer-events-auto'
                        : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto'
                    }`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
};

export default RelationEdgeLayer;
