import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GripVertical, Minus, Palette, Plus, X } from 'lucide-react';
import { APP_COPY, INK_TEXT_COLORS } from '../data/mockData';
import {
  getBranchBezierGeometry,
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
  readonly selectedBranchEdgeNodeId?: string | null;
  readonly editingBranchEdgeNodeId?: string | null;
  readonly interactive: boolean;
  readonly onCanvasPanStart?: (clientX: number, clientY: number) => void;
  readonly onCanvasPanMove?: (clientX: number, clientY: number) => void;
  readonly onCanvasPanEnd?: () => void;
  readonly onSelectRelation: (relationId: string | null) => void;
  readonly onStartEditRelation: (relationId: string) => void;
  readonly onUpdateRelationLabel: (relationId: string, nextLabel: string) => void;
  readonly onUpdateRelationColor?: (relationId: string, color: string) => void;
  readonly onUpdateRelationFontSize?: (relationId: string, fontSize: number) => void;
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
  readonly onSelectBranchEdge?: (childNodeId: string | null) => void;
  readonly onStartEditBranchEdge?: (childNodeId: string) => void;
  readonly onUpdateBranchEdgeLabel?: (childNodeId: string, nextLabel: string) => void;
  readonly onFinishEditBranchEdge?: () => void;
  readonly onClearBranchEdgeLabel?: (childNodeId: string) => void;
  readonly onUpdateBranchEdgeLabelOffset?: (
    childNodeId: string,
    labelOffsetX: number,
    labelOffsetY: number,
  ) => void;
  readonly onUpdateBranchEdgeColor?: (childNodeId: string, color: string) => void;
  readonly onUpdateBranchEdgeFontSize?: (childNodeId: string, fontSize: number) => void;
}

const DEFAULT_INK_HEX = INK_TEXT_COLORS[0].hex;
const LEGACY_INK_HEX = '#1E1D1B';
const SVG_HALF_EXTENT = 3000;
const SVG_EXTENT = SVG_HALF_EXTENT * 2;
const DRAG_THRESHOLD_PX = 4;
const PAN_THRESHOLD_PX = 7;
const DEFAULT_EDGE_FONT_SIZE = 13;
const MIN_EDGE_FONT_SIZE = 11;
const MAX_EDGE_FONT_SIZE = 28;
const BRANCH_LABEL_PLACEHOLDER = '輸入連線備註';

function isDefaultInkColor(color: string | undefined): boolean {
  if (!color) return true;
  const upper = color.toUpperCase();
  return upper === DEFAULT_INK_HEX.toUpperCase() || upper === LEGACY_INK_HEX;
}

function clampEdgeFontSize(size: number): number {
  return Math.max(MIN_EDGE_FONT_SIZE, Math.min(MAX_EDGE_FONT_SIZE, Math.round(size)));
}

interface ActiveEdgeDrag {
  readonly kind: 'curve' | 'label' | 'branch-label';
  readonly targetId: string;
  readonly pointerId: number;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly originX: number;
  readonly originY: number;
  moved: boolean;
}

interface PendingTapOrPan {
  readonly kind: 'relation' | 'branch';
  readonly targetId: string;
  readonly openEditorOnTap: boolean;
  readonly pointerId: number;
  readonly startClientX: number;
  readonly startClientY: number;
  panning: boolean;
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
  selectedBranchEdgeNodeId = null,
  editingBranchEdgeNodeId = null,
  interactive,
  onCanvasPanStart,
  onCanvasPanMove,
  onCanvasPanEnd,
  onSelectRelation,
  onStartEditRelation,
  onUpdateRelationLabel,
  onUpdateRelationColor,
  onUpdateRelationFontSize,
  onFinishEditRelation,
  onTypingRelationActivity,
  onDeleteRelation,
  onRelationTransformStart,
  onUpdateRelationControl,
  onResetRelationControl,
  onUpdateRelationLabelOffset,
  onRelationTransformEnd,
  onSelectBranchEdge,
  onStartEditBranchEdge,
  onUpdateBranchEdgeLabel,
  onFinishEditBranchEdge,
  onClearBranchEdgeLabel,
  onUpdateBranchEdgeLabelOffset,
  onUpdateBranchEdgeColor,
  onUpdateBranchEdgeFontSize,
}) => {
  const [draftLabel, setDraftLabel] = useState('');
  const [draftBranchLabel, setDraftBranchLabel] = useState('');
  const [hoveredRelationId, setHoveredRelationId] = useState<string | null>(null);
  const [hoveredBranchChildId, setHoveredBranchChildId] = useState<string | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const prevEditingIdRef = useRef<string | null>(null);
  const draftLabelRef = useRef('');
  const committedRelationIdRef = useRef<string | null>(null);
  const canceledByEscapeRef = useRef(false);
  const onUpdateRelationLabelRef = useRef(onUpdateRelationLabel);
  onUpdateRelationLabelRef.current = onUpdateRelationLabel;

  const branchInputRef = useRef<HTMLInputElement | null>(null);
  const prevEditingBranchIdRef = useRef<string | null>(null);
  const draftBranchLabelRef = useRef('');
  const committedBranchIdRef = useRef<string | null>(null);
  const branchCanceledByEscapeRef = useRef(false);
  const onUpdateBranchEdgeLabelRef = useRef(onUpdateBranchEdgeLabel);
  onUpdateBranchEdgeLabelRef.current = onUpdateBranchEdgeLabel;

  const dragRef = useRef<ActiveEdgeDrag | null>(null);
  const pendingTapRef = useRef<PendingTapOrPan | null>(null);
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

  const editingBranchNode = useMemo(
    () => (editingBranchEdgeNodeId ? nodeMap.get(editingBranchEdgeNodeId) ?? null : null),
    [nodeMap, editingBranchEdgeNodeId],
  );

  // Sync relation inline editor lifecycle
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

  // Sync parent-child branch note inline editor lifecycle
  useEffect(() => {
    const prevId = prevEditingBranchIdRef.current;
    const nextId = editingBranchNode?.id ?? null;

    if (prevId && prevId !== nextId) {
      if (!branchCanceledByEscapeRef.current && committedBranchIdRef.current !== prevId) {
        committedBranchIdRef.current = prevId;
        const trimmed = draftBranchLabelRef.current.trim();
        onUpdateBranchEdgeLabelRef.current?.(prevId, trimmed);
      }
    }

    if (!editingBranchNode) {
      prevEditingBranchIdRef.current = null;
      return;
    }
    if (prevId === editingBranchNode.id) return;
    prevEditingBranchIdRef.current = editingBranchNode.id;
    committedBranchIdRef.current = null;
    branchCanceledByEscapeRef.current = false;
    const initial = editingBranchNode.branchLabel ?? '';
    draftBranchLabelRef.current = initial;
    setDraftBranchLabel(initial);
    const frameId = window.requestAnimationFrame(() => {
      const el = branchInputRef.current;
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
  }, [editingBranchNode]);

  const branchEdges = useMemo(() => {
    const result: {
      readonly id: string;
      readonly child: MindMapNode;
      readonly geom: ReturnType<typeof getBranchBezierGeometry>;
      readonly labelDistFromMid: number;
      readonly isHighlighted: boolean;
    }[] = [];

    nodes.forEach((child) => {
      if (!child.parentId) return;
      const parent = nodeMap.get(child.parentId);
      if (!parent) return;
      const geom = getBranchBezierGeometry(parent, child);
      result.push({
        id: `edge-${parent.id}-${child.id}`,
        child,
        geom,
        labelDistFromMid: Math.hypot(geom.labelX - geom.midX, geom.labelY - geom.midY),
        isHighlighted:
          selectedNodeSet.has(child.id) ||
          selectedNodeSet.has(parent.id) ||
          selectedBranchEdgeNodeId === child.id ||
          editingBranchEdgeNodeId === child.id,
      });
    });

    return result;
  }, [nodes, nodeMap, selectedNodeSet, selectedBranchEdgeNodeId, editingBranchEdgeNodeId]);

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

  const commitBranchDraft = (childNodeId: string) => {
    if (branchCanceledByEscapeRef.current || committedBranchIdRef.current === childNodeId) return;
    committedBranchIdRef.current = childNodeId;
    const latestValue = branchInputRef.current?.value ?? draftBranchLabelRef.current;
    draftBranchLabelRef.current = latestValue;
    const trimmed = latestValue.trim();
    onUpdateBranchEdgeLabel?.(childNodeId, trimmed);
    onFinishEditBranchEdge?.();
  };

  // ===========================================================================
  // Reliable 1-Tap Select + Delegated Canvas Pan (never stolen by canvasRef!)
  // ===========================================================================
  const beginPendingTapOrPan = (
    event: React.PointerEvent<Element>,
    kind: 'relation' | 'branch',
    targetId: string,
    openEditorOnTap: boolean,
  ) => {
    if (!interactive) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.stopPropagation();

    try {
      (event.currentTarget as Element & { setPointerCapture?: (id: number) => void })
        .setPointerCapture?.(event.pointerId);
    } catch {
      // Laptop clickpad tap-to-click can release within same tick; proceed without aborting
    }

    pendingTapRef.current = {
      kind,
      targetId,
      openEditorOnTap,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      panning: false,
    };
  };

  const movePendingTapOrPan = (event: React.PointerEvent<Element>): boolean => {
    const pending = pendingTapRef.current;
    if (!pending || pending.pointerId !== event.pointerId) return false;
    event.stopPropagation();

    if (!pending.panning) {
      const dist = Math.hypot(
        event.clientX - pending.startClientX,
        event.clientY - pending.startClientY,
      );
      if (dist >= PAN_THRESHOLD_PX) {
        pending.panning = true;
        onCanvasPanStart?.(pending.startClientX, pending.startClientY);
        onCanvasPanMove?.(event.clientX, event.clientY);
      }
      return true;
    }

    onCanvasPanMove?.(event.clientX, event.clientY);
    return true;
  };

  const endPendingTapOrPan = (event: React.PointerEvent<Element>): boolean => {
    const pending = pendingTapRef.current;
    if (!pending || pending.pointerId !== event.pointerId) return false;
    pendingTapRef.current = null;
    event.stopPropagation();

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

    if (pending.panning) {
      onCanvasPanEnd?.();
      return true;
    }

    if (event.type === 'pointerup') {
      if (pending.kind === 'branch') {
        onSelectBranchEdge?.(pending.targetId);
        if (pending.openEditorOnTap) {
          onStartEditBranchEdge?.(pending.targetId);
        }
      } else {
        onSelectRelation(pending.targetId);
        if (pending.openEditorOnTap) {
          onStartEditRelation(pending.targetId);
        }
      }
    }
    return true;
  };

  // ===========================================================================
  // 1:1 Pointer Drag Handlers for Relation Curve, Relation Label & Branch Note
  // ===========================================================================
  const beginDrag = (
    event: React.PointerEvent<Element>,
    kind: 'curve' | 'label' | 'branch-label',
    targetId: string,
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

    if (kind === 'branch-label') {
      onSelectBranchEdge?.(targetId);
    } else {
      onSelectRelation(targetId);
    }
    onRelationTransformStart?.();

    dragRef.current = {
      kind,
      targetId,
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
      setDraggingKey(`${drag.kind}:${drag.targetId}`);
    }

    const safeZoom = Math.max(0.2, zoom || 1);
    const dxWorld = dxScreen / safeZoom;
    const dyWorld = dyScreen / safeZoom;

    if (drag.kind === 'curve') {
      // Moving midpoint B(0.5) by (dxWorld, dyWorld) shifts Bezier control point C by 2x
      onUpdateRelationControl?.(
        drag.targetId,
        Math.round(drag.originX + dxWorld * 2),
        Math.round(drag.originY + dyWorld * 2),
      );
    } else if (drag.kind === 'label') {
      onUpdateRelationLabelOffset?.(
        drag.targetId,
        Math.round(drag.originX + dxWorld),
        Math.round(drag.originY + dyWorld),
      );
    } else {
      onUpdateBranchEdgeLabelOffset?.(
        drag.targetId,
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
    } else if (event.type === 'pointerup' && onShortClick) {
      onShortClick();
    }
  };

  const renderInlineStyleBar = (
    currentColor: string | undefined,
    currentFontSize: number,
    onColorChange?: (hex: string) => void,
    onFontSizeChange?: (nextSize: number) => void,
  ) => {
    if (!onColorChange && !onFontSizeChange) return null;
    const resolvedColor = currentColor || DEFAULT_INK_HEX;
    const resolvedSize = clampEdgeFontSize(currentFontSize);

    return (
      <div
        data-edge-style-bar="true"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        className="mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 bg-surface/95 dark:bg-night-elevated/95 border border-line dark:border-night-border shadow-nodes-pill backdrop-blur-md whitespace-nowrap"
      >
        {onColorChange && (
          <div className="flex items-center gap-1 pr-1.5 border-r border-line dark:border-night-border">
            {INK_TEXT_COLORS.map((swatch) => {
              const active = resolvedColor.toUpperCase() === swatch.hex.toUpperCase();
              return (
                <button
                  key={swatch.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onColorChange(swatch.hex)}
                  title={`改為${swatch.name}`}
                  aria-label={`改為${swatch.name}`}
                  style={{ backgroundColor: swatch.hex }}
                  className={`w-4 h-4 rounded-full border transition-transform duration-150 ${
                    active
                      ? 'scale-125 ring-2 ring-rootStroke border-surface dark:border-night-ink'
                      : 'border-ink/20 dark:border-ink-paper-light/25 hover:scale-110'
                  }`}
                />
              );
            })}
            <label
              title="自訂顏色"
              className="relative w-4 h-4 rounded-full flex items-center justify-center border border-line dark:border-night-border text-muted hover:text-ink dark:hover:text-ink-paper-light cursor-pointer overflow-hidden"
            >
              <Palette className="w-2.5 h-2.5" />
              <input
                type="color"
                aria-label="自訂連線顏色"
                value={resolvedColor}
                onChange={(e) => onColorChange(e.target.value)}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
              />
            </label>
          </div>
        )}

        {onFontSizeChange && (
          <div className="flex items-center gap-0.5 text-ink dark:text-ink-paper-light">
            <button
              type="button"
              disabled={resolvedSize <= MIN_EDGE_FONT_SIZE}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onFontSizeChange(clampEdgeFontSize(resolvedSize - 2))}
              title="縮小備註字體"
              aria-label="縮小備註字體"
              className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-paper dark:hover:bg-night-slate disabled:opacity-35 transition-colors"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="text-[11px] font-semibold tabular-nums min-w-[22px] text-center select-none">
              {resolvedSize}
            </span>
            <button
              type="button"
              disabled={resolvedSize >= MAX_EDGE_FONT_SIZE}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onFontSizeChange(clampEdgeFontSize(resolvedSize + 2))}
              title="放大備註字體"
              aria-label="放大備註字體"
              className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-paper dark:hover:bg-night-slate disabled:opacity-35 transition-colors"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>
    );
  };

  const hasActiveEdgeSelection = Boolean(
    selectedRelationId ||
      editingRelationId ||
      selectedBranchEdgeNodeId ||
      editingBranchEdgeNodeId,
  );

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
        {/* Parent-to-child smooth Nodes connector curves (interactive: single-click to add/select branch note) */}
        {branchEdges.map(({ id, child, geom, labelDistFromMid, isHighlighted }) => {
          const isEdgeSelected =
            selectedBranchEdgeNodeId === child.id || editingBranchEdgeNodeId === child.id;
          const isEdgeHovered = hoveredBranchChildId === child.id;
          const hasLabel = Boolean(child.branchLabel && child.branchLabel.trim().length > 0);
          const hasCustomColor = Boolean(child.branchColor && !isDefaultInkColor(child.branchColor));
          const customStroke = hasCustomColor ? child.branchColor : undefined;

          return (
            <g
              key={id}
              onPointerEnter={() => setHoveredBranchChildId(child.id)}
              onPointerLeave={() => {
                if (draggingKey !== `branch-label:${child.id}`) {
                  setHoveredBranchChildId((prev) => (prev === child.id ? null : prev));
                }
              }}
            >
              {/* Subtle dotted leader line when branch note pill is dragged far from the curve */}
              {hasLabel && labelDistFromMid > 46 && (
                <line
                  x1={geom.midX}
                  y1={geom.midY}
                  x2={geom.labelX}
                  y2={geom.labelY}
                  stroke={customStroke ?? 'currentColor'}
                  strokeWidth={1.15}
                  strokeDasharray="3 4"
                  opacity={isEdgeSelected || isEdgeHovered ? 0.55 : 0.3}
                  className={customStroke ? undefined : 'text-borderStrong dark:text-night-border'}
                />
              )}

              {/* Wide invisible click target along parent-child line (1-click select/add, drag pans canvas) */}
              {interactive && onSelectBranchEdge && (
                <path
                  d={geom.path}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={20}
                  className="pointer-events-auto cursor-pointer"
                  onPointerDown={(e) => beginPendingTapOrPan(e, 'branch', child.id, !hasLabel)}
                  onPointerMove={(e) => {
                    movePendingTapOrPan(e);
                  }}
                  onPointerUp={(e) => {
                    endPendingTapOrPan(e);
                  }}
                  onPointerCancel={(e) => {
                    endPendingTapOrPan(e);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSelectBranchEdge(child.id);
                    onStartEditBranchEdge?.(child.id);
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <title>{hasLabel ? '點擊選取連線備註（雙擊編輯）' : '點擊在連線中間添加備註'}</title>
                </path>
              )}

              {(isHighlighted || isEdgeHovered) && (
                <path
                  d={geom.path}
                  fill="none"
                  stroke={customStroke ?? 'currentColor'}
                  strokeWidth={isEdgeSelected ? 6 : 5.5}
                  strokeLinecap="round"
                  opacity={customStroke ? 0.22 : undefined}
                  className={
                    customStroke ? undefined : 'text-rootStroke/25 dark:text-rootStroke/20'
                  }
                />
              )}

              <path
                d={geom.path}
                fill="none"
                stroke={customStroke ?? 'currentColor'}
                strokeWidth={isHighlighted || isEdgeHovered ? 2.4 : 1.9}
                strokeLinecap="round"
                className={
                  customStroke
                    ? undefined
                    : isHighlighted || isEdgeHovered
                      ? 'text-rootStroke dark:text-gold-radiant'
                      : 'text-borderStrong dark:text-night-border'
                }
              />
            </g>
          );
        })}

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

                {/* Wide invisible hit target: 1-tap select (drag pans canvas); once selected, drag bends curve */}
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
                        beginPendingTapOrPan(e, 'relation', relation.id, false);
                        return;
                      }
                      beginDrag(e, 'curve', relation.id, geom.controlOffsetX, geom.controlOffsetY);
                    }}
                    onPointerMove={(e) => {
                      if (movePendingTapOrPan(e)) return;
                      moveDrag(e);
                    }}
                    onPointerUp={(e) => {
                      if (endPendingTapOrPan(e)) return;
                      endDrag(e);
                    }}
                    onPointerCancel={(e) => {
                      if (endPendingTapOrPan(e)) return;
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
          },
        )}
      </svg>

      {/* Interactive Branch Midpoint Add Hotspots, Branch Notes & Relation Labels (z-[35] when active so never blocked by node hover bridges!) */}
      <div
        className={`absolute left-0 top-0 pointer-events-none ${
          hasActiveEdgeSelection ? 'z-[35]' : 'z-[31]'
        }`}
      >
        {/* 1a. Midpoint 1-click '+' hotspot on empty parent-child lines (sits above node hover bridge at z-[31], clear of node '+' buttons) */}
        {interactive &&
          onSelectBranchEdge &&
          branchEdges.map(({ child, geom }) => {
            const hasLabel = Boolean(child.branchLabel && child.branchLabel.trim().length > 0);
            const isSelected = selectedBranchEdgeNodeId === child.id;
            const isEditing = editingBranchEdgeNodeId === child.id;
            if (hasLabel || isSelected || isEditing) return null;
            const isHovered = hoveredBranchChildId === child.id;

            return (
              <button
                key={`branch-hotspot-${child.id}`}
                type="button"
                data-branch-add-note={child.id}
                aria-label="在父子連線中間添加備註"
                title="點擊在連線中間添加備註"
                style={{
                  transform: `translate3d(${geom.midX}px, ${geom.midY}px, 0) translate(-50%, -50%)`,
                }}
                onPointerEnter={() => setHoveredBranchChildId(child.id)}
                onPointerLeave={() =>
                  setHoveredBranchChildId((prev) => (prev === child.id ? null : prev))
                }
                onPointerDown={(e) => beginPendingTapOrPan(e, 'branch', child.id, true)}
                onPointerMove={(e) => {
                  movePendingTapOrPan(e);
                }}
                onPointerUp={(e) => {
                  endPendingTapOrPan(e);
                }}
                onPointerCancel={(e) => {
                  endPendingTapOrPan(e);
                }}
                onClick={(e) => e.stopPropagation()}
                className="pointer-events-auto absolute left-0 top-0 w-6 h-6 rounded-full flex items-center justify-center cursor-pointer"
              >
                <span
                  className={`w-4 h-4 rounded-full bg-surface/95 dark:bg-night-elevated/95 border border-rootStroke text-rootStroke shadow-sm flex items-center justify-center transition-opacity duration-150 ${
                    isHovered ? 'opacity-100 scale-100' : 'opacity-0 scale-90'
                  }`}
                >
                  <Plus className="w-2.5 h-2.5 stroke-[2.6]" />
                </span>
              </button>
            );
          })}

        {/* 1b. Parent-Child Branch Line Notes */}
        {branchEdges.map(({ child, geom }) => {
          const isEditing = editingBranchEdgeNodeId === child.id;
          const isSelected = selectedBranchEdgeNodeId === child.id;
          const hasLabel = Boolean(child.branchLabel && child.branchLabel.trim().length > 0);
          if (!hasLabel && !isEditing && !isSelected) return null;

          const isDraggingLabel = draggingKey === `branch-label:${child.id}`;
          const useThemeInk = isDefaultInkColor(child.branchColor);
          const fontSize = clampEdgeFontSize(child.branchFontSize ?? DEFAULT_EDGE_FONT_SIZE);

          return (
            <div
              key={`branch-label-${child.id}`}
              data-branch-label-node-id={child.id}
              style={{
                transform: `translate3d(${geom.labelX}px, ${geom.labelY}px, 0) translate(-50%, -50%)`,
              }}
              className={`absolute left-0 top-0 flex flex-col items-center ${
                isSelected || isEditing ? 'z-20' : 'z-10'
              } ${interactive ? 'pointer-events-auto' : 'pointer-events-none'}`}
              onPointerEnter={() => setHoveredBranchChildId(child.id)}
              onPointerLeave={() => {
                if (!isDraggingLabel) {
                  setHoveredBranchChildId((prev) => (prev === child.id ? null : prev));
                }
              }}
              onPointerDown={(e) => {
                if (isEditing) {
                  e.stopPropagation();
                  return;
                }
                const target = e.target as HTMLElement | null;
                if (
                  target?.closest('[data-branch-label-delete="true"]') ||
                  target?.closest('[data-edge-style-bar="true"]')
                ) {
                  e.stopPropagation();
                  return;
                }
                if (!isSelected) {
                  beginPendingTapOrPan(e, 'branch', child.id, !hasLabel);
                  return;
                }
                beginDrag(e, 'branch-label', child.id, geom.labelOffsetX, geom.labelOffsetY);
              }}
              onPointerMove={(e) => {
                if (isEditing) return;
                if (movePendingTapOrPan(e)) return;
                moveDrag(e);
              }}
              onPointerUp={(e) => {
                if (isEditing) return;
                if (endPendingTapOrPan(e)) return;
                endDrag(e, () => {
                  onSelectBranchEdge?.(child.id);
                  onStartEditBranchEdge?.(child.id);
                });
              }}
              onPointerCancel={(e) => {
                if (endPendingTapOrPan(e)) return;
                if (!isEditing) endDrag(e);
              }}
              onDoubleClick={(e) => {
                if (!interactive || isEditing) return;
                e.stopPropagation();
                onSelectBranchEdge?.(child.id);
                onStartEditBranchEdge?.(child.id);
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
                {!isEditing && interactive && hasLabel && (
                  <GripVertical
                    aria-hidden="true"
                    className="w-3 h-3 shrink-0 text-muted-soft/75 group-hover:text-muted dark:group-hover:text-ink-paper-light/80 transition-colors duration-150"
                  />
                )}

                {isEditing ? (
                  <input
                    ref={branchInputRef}
                    type="text"
                    data-branch-label-editor="true"
                    enterKeyHint="done"
                    value={draftBranchLabel}
                    placeholder={BRANCH_LABEL_PLACEHOLDER}
                    style={{
                      fontSize: `${fontSize}px`,
                      ...(useThemeInk ? {} : { color: child.branchColor }),
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      const next = e.target.value;
                      draftBranchLabelRef.current = next;
                      setDraftBranchLabel(next);
                    }}
                    onCompositionUpdate={(e) => {
                      draftBranchLabelRef.current = e.currentTarget.value;
                    }}
                    onCompositionEnd={(e) => {
                      const next = e.currentTarget.value;
                      draftBranchLabelRef.current = next;
                      setDraftBranchLabel(next);
                    }}
                    onBlur={(e) => {
                      const nextFocused = e.relatedTarget as HTMLElement | null;
                      if (nextFocused?.closest('[data-edge-style-bar="true"]')) {
                        // Keep editor/selection alive when interacting with the native color picker
                        const trimmed = (branchInputRef.current?.value ?? draftBranchLabelRef.current).trim();
                        if (trimmed) {
                          onUpdateBranchEdgeLabel?.(child.id, trimmed);
                        }
                        return;
                      }
                      commitBranchDraft(child.id);
                    }}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') {
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                        e.preventDefault();
                        commitBranchDraft(child.id);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        branchCanceledByEscapeRef.current = true;
                        committedBranchIdRef.current = child.id;
                        onFinishEditBranchEdge?.();
                      }
                    }}
                    className="bg-transparent outline-none text-center min-w-[100px] max-w-[240px] text-ink dark:text-ink-paper-light placeholder:text-muted-soft"
                    aria-label="編輯父子連線備註"
                  />
                ) : (
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      if (performance.now() < suppressNextClickRef.current) return;
                    }}
                    style={{
                      fontSize: `${fontSize}px`,
                      ...(hasLabel && !useThemeInk ? { color: child.branchColor } : {}),
                    }}
                    className={`font-medium leading-snug whitespace-nowrap max-w-[240px] truncate pr-0.5 select-none ${
                      !hasLabel
                        ? 'text-muted-soft dark:text-ink-mist'
                        : useThemeInk
                          ? 'text-ink dark:text-ink-paper-light'
                          : ''
                    }`}
                    title="點擊選取後可改顏色、字體大小、拖曳位置或再點編輯備註"
                  >
                    {hasLabel ? child.branchLabel : BRANCH_LABEL_PLACEHOLDER}
                  </span>
                )}

                {interactive && !isEditing && hasLabel && onClearBranchEdgeLabel && (
                  <button
                    type="button"
                    data-branch-label-delete="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      onClearBranchEdgeLabel(child.id);
                    }}
                    aria-label="清除此連線備註"
                    title="清除備註（保留節點連線）"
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

              {interactive &&
                (isSelected || isEditing) &&
                renderInlineStyleBar(
                  child.branchColor,
                  fontSize,
                  onUpdateBranchEdgeColor
                    ? (hex) => onUpdateBranchEdgeColor(child.id, hex)
                    : undefined,
                  onUpdateBranchEdgeFontSize
                    ? (sz) => onUpdateBranchEdgeFontSize(child.id, sz)
                    : undefined,
                )}
            </div>
          );
        })}

        {/* 2. Cross-Branch & Image Relation Labels */}
        {relationGeometries.map(({ relation, geom }) => {
          const isEditing = editingRelationId === relation.id;
          const isSelected = selectedRelationId === relation.id;
          const isDraggingLabel = draggingKey === `label:${relation.id}`;
          const isPlaceholder =
            !relation.label || relation.label === APP_COPY.defaultRelationLabel;
          const useThemeInk = isDefaultInkColor(relation.color);
          const fontSize = clampEdgeFontSize(relation.fontSize ?? DEFAULT_EDGE_FONT_SIZE);

          return (
            <div
              key={`rel-label-${relation.id}`}
              data-relation-label-id={relation.id}
              style={{
                transform: `translate3d(${geom.labelX}px, ${geom.labelY}px, 0) translate(-50%, -50%)`,
              }}
              className={`absolute left-0 top-0 flex flex-col items-center ${
                isSelected || isEditing ? 'z-20' : 'z-10'
              } ${interactive ? 'pointer-events-auto' : 'pointer-events-none'}`}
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
                if (
                  target?.closest('[data-relation-delete="true"]') ||
                  target?.closest('[data-edge-style-bar="true"]')
                ) {
                  e.stopPropagation();
                  return;
                }
                // 1-click select with delegated canvas pan on drag (never stolen by canvasRef)
                if (!isSelected) {
                  beginPendingTapOrPan(e, 'relation', relation.id, false);
                  return;
                }
                beginDrag(e, 'label', relation.id, geom.labelOffsetX, geom.labelOffsetY);
              }}
              onPointerMove={(e) => {
                if (isEditing) return;
                if (movePendingTapOrPan(e)) return;
                moveDrag(e);
              }}
              onPointerUp={(e) => {
                if (isEditing) return;
                if (endPendingTapOrPan(e)) return;
                endDrag(e, () => {
                  onSelectRelation(relation.id);
                  onStartEditRelation(relation.id);
                });
              }}
              onPointerCancel={(e) => {
                if (endPendingTapOrPan(e)) return;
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
                    style={{
                      fontSize: `${fontSize}px`,
                      ...(useThemeInk ? {} : { color: relation.color }),
                    }}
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
                    onBlur={(e) => {
                      const nextFocused = e.relatedTarget as HTMLElement | null;
                      if (nextFocused?.closest('[data-edge-style-bar="true"]')) {
                        const trimmed = (inputRef.current?.value ?? draftLabelRef.current).trim();
                        if (trimmed) {
                          onUpdateRelationLabel(relation.id, trimmed);
                        }
                        return;
                      }
                      commitDraft(relation.id);
                    }}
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
                    className="bg-transparent outline-none text-center min-w-[112px] max-w-[240px] text-ink dark:text-ink-paper-light placeholder:text-muted-soft"
                    aria-label="編輯關聯說明"
                  />
                ) : (
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      if (performance.now() < suppressNextClickRef.current) return;
                    }}
                    style={{
                      fontSize: `${fontSize}px`,
                      ...(!isPlaceholder && !useThemeInk ? { color: relation.color } : {}),
                    }}
                    className={`font-medium leading-snug whitespace-nowrap max-w-[240px] truncate pr-0.5 select-none ${
                      isPlaceholder
                        ? 'text-muted-soft dark:text-ink-mist'
                        : useThemeInk
                          ? 'text-ink dark:text-ink-paper-light'
                          : ''
                    }`}
                    title="點擊選取後可改顏色、字體大小、拖曳位置或再點編輯文字"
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

              {interactive &&
                (isSelected || isEditing) &&
                renderInlineStyleBar(
                  relation.color,
                  fontSize,
                  onUpdateRelationColor
                    ? (hex) => onUpdateRelationColor(relation.id, hex)
                    : undefined,
                  onUpdateRelationFontSize
                    ? (sz) => onUpdateRelationFontSize(relation.id, sz)
                    : undefined,
                )}
            </div>
          );
        })}
      </div>
    </>
  );
};

export default RelationEdgeLayer;
