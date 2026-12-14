import type { BranchDirection, MindMapNode, MindMapRelation, SubjectMindMap } from '../types';
import { APP_COPY } from '../data/mockData';

export interface NodeBounds {
  readonly width: number;
  readonly height: number;
}

interface PlacedNodeEntry {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly halfW: number;
  readonly halfH: number;
}

interface SubtreeLayout {
  readonly nodes: readonly PlacedNodeEntry[];
  readonly tightMinX: number;
  readonly tightMaxX: number;
  readonly tightMinY: number;
  readonly tightMaxY: number;
  readonly paddedMinX: number;
  readonly paddedMaxX: number;
  readonly paddedMinY: number;
  readonly paddedMaxY: number;
}

const DEPTH_GAP = 84;
const LEAF_PAD_Y = 30;
const LEAF_PAD_X = 34;
const SIBLING_GAP = 18;
const ORTHO_GAP = 72;
const QUADRANT_CLEARANCE = 40;

function oppositeDirection(dir: BranchDirection): BranchDirection {
  switch (dir) {
    case 'right':
      return 'left';
    case 'left':
      return 'right';
    case 'top':
      return 'bottom';
    case 'bottom':
      return 'top';
  }
}

/**
 * Conservatively estimates a MindMapNodeCard's rendered bounding box from text,
 * font size, root styling, and line-wrapping inside the card max-width.
 */
export function estimateNodeBounds(node: MindMapNode): NodeBounds {
  const rawText = (node.text || APP_COPY.defaultRootNodeText).trim() || APP_COPY.defaultRootNodeText;
  const fontSize = Math.max(14, node.fontSize || 18);
  const textLen = Array.from(rawText).length;
  const minW = node.isRoot ? 184 : 156;
  const maxW = 280;
  const padX = node.isRoot ? 64 : 56;

  const rawTextWidth = textLen * fontSize;
  const rawW = rawTextWidth + padX;
  const estW = Math.max(minW, Math.min(maxW, Math.ceil(rawW)));
  const innerMaxWidth = Math.max(84, maxW - padX);
  const estimatedLines =
    rawW <= maxW ? 1 : Math.max(2, Math.ceil((rawTextWidth * 1.06) / innerMaxWidth));
  const singleLineH = Math.max(54, Math.ceil(fontSize * 1.5 + 32));
  const estH =
    estimatedLines > 1
      ? Math.max(singleLineH, Math.ceil(estimatedLines * fontSize * 1.48 + 32))
      : singleLineH;

  return {
    width: Math.max(estW, node.width ?? 0),
    height: Math.max(estH, node.height ?? 0),
  };
}

function collectDescendantIds(nodes: readonly MindMapNode[], rootId: string): Set<string> {
  const result = new Set<string>();
  const stack = [rootId];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    for (const node of nodes) {
      if (node.parentId === current && !result.has(node.id)) {
        result.add(node.id);
        stack.push(node.id);
      }
    }
  }
  return result;
}

interface PlacedGroupResult {
  readonly entries: PlacedNodeEntry[];
  readonly tightMinX: number;
  readonly tightMaxX: number;
  readonly tightMinY: number;
  readonly tightMaxY: number;
  readonly paddedMinX: number;
  readonly paddedMaxX: number;
  readonly paddedMinY: number;
  readonly paddedMaxY: number;
}

function createEmptyGroup(): PlacedGroupResult {
  return {
    entries: [],
    tightMinX: Infinity,
    tightMaxX: -Infinity,
    tightMinY: Infinity,
    tightMaxY: -Infinity,
    paddedMinX: Infinity,
    paddedMaxX: -Infinity,
    paddedMinY: Infinity,
    paddedMaxY: -Infinity,
  };
}

function appendShiftedLayout(
  group: PlacedGroupResult,
  layout: SubtreeLayout,
  offsetX: number,
  offsetY: number,
): PlacedGroupResult {
  for (const entry of layout.nodes) {
    group.entries.push({
      id: entry.id,
      x: entry.x + offsetX,
      y: entry.y + offsetY,
      halfW: entry.halfW,
      halfH: entry.halfH,
    });
  }
  return {
    entries: group.entries,
    tightMinX: Math.min(group.tightMinX, layout.tightMinX + offsetX),
    tightMaxX: Math.max(group.tightMaxX, layout.tightMaxX + offsetX),
    tightMinY: Math.min(group.tightMinY, layout.tightMinY + offsetY),
    tightMaxY: Math.max(group.tightMaxY, layout.tightMaxY + offsetY),
    paddedMinX: Math.min(group.paddedMinX, layout.paddedMinX + offsetX),
    paddedMaxX: Math.max(group.paddedMaxX, layout.paddedMaxX + offsetX),
    paddedMinY: Math.min(group.paddedMinY, layout.paddedMinY + offsetY),
    paddedMaxY: Math.max(group.paddedMaxY, layout.paddedMaxY + offsetY),
  };
}

function packVerticalChildren(
  layouts: readonly SubtreeLayout[],
  getOffsetX: (layout: SubtreeLayout) => number,
  centerY = 0,
): PlacedGroupResult {
  let group = createEmptyGroup();
  if (layouts.length === 0) return group;

  const totalSpan =
    layouts.reduce((sum, layout) => sum + (layout.paddedMaxY - layout.paddedMinY), 0) +
    (layouts.length - 1) * SIBLING_GAP;
  let cursorY = centerY - totalSpan / 2;

  for (const layout of layouts) {
    const offsetY = cursorY - layout.paddedMinY;
    const offsetX = getOffsetX(layout);
    group = appendShiftedLayout(group, layout, offsetX, offsetY);
    cursorY += layout.paddedMaxY - layout.paddedMinY + SIBLING_GAP;
  }

  return group;
}

function packHorizontalChildren(
  layouts: readonly SubtreeLayout[],
  getOffsetY: (layout: SubtreeLayout) => number,
  centerX = 0,
): PlacedGroupResult {
  let group = createEmptyGroup();
  if (layouts.length === 0) return group;

  const totalSpan =
    layouts.reduce((sum, layout) => sum + (layout.paddedMaxX - layout.paddedMinX), 0) +
    (layouts.length - 1) * SIBLING_GAP;
  let cursorX = centerX - totalSpan / 2;

  for (const layout of layouts) {
    const offsetX = cursorX - layout.paddedMinX;
    const offsetY = getOffsetY(layout);
    group = appendShiftedLayout(group, layout, offsetX, offsetY);
    cursorX += layout.paddedMaxX - layout.paddedMinX + SIBLING_GAP;
  }

  return group;
}

/**
 * Recursively computes non-overlapping subtree layouts across all 4 cardinal
 * directions and arbitrary depths (level 1, 2, 3, 4+), including orthogonal
 * child branches, guaranteeing zero bounding-box overlaps.
 */
export function rebalanceMindMapTree(nodes: readonly MindMapNode[]): readonly MindMapNode[] {
  if (nodes.length <= 1) return nodes;

  const root =
    nodes.find((n) => n.isRoot) ?? nodes.find((n) => n.parentId === null) ?? nodes[0];
  if (!root) return nodes;

  const nodeMap = new Map<string, MindMapNode>();
  const childrenByParent = new Map<string, MindMapNode[]>();
  const boundsById = new Map<string, NodeBounds>();

  for (const node of nodes) {
    nodeMap.set(node.id, node);
    boundsById.set(node.id, estimateNodeBounds(node));
    if (node.parentId) {
      const list = childrenByParent.get(node.parentId);
      if (list) {
        list.push(node);
      } else {
        childrenByParent.set(node.parentId, [node]);
      }
    }
  }

  const visited = new Set<string>([root.id]);

  const layoutSubtree = (nodeId: string, primaryDir: BranchDirection): SubtreeLayout => {
    const bounds = boundsById.get(nodeId) ?? { width: 156, height: 54 };
    const halfW = bounds.width / 2;
    const halfH = bounds.height / 2;

    const rawChildren = (childrenByParent.get(nodeId) ?? []).filter((c) => !visited.has(c.id));
    rawChildren.forEach((c) => visited.add(c.id));

    const byDir: Record<BranchDirection, MindMapNode[]> = {
      top: [],
      right: [],
      bottom: [],
      left: [],
    };
    for (const child of rawChildren) {
      const dir = child.direction ?? primaryDir;
      byDir[dir].push(child);
    }

    const isHorizontal = primaryDir === 'right' || primaryDir === 'left';
    const reverseDir = oppositeDirection(primaryDir);

    let tightMinX = -halfW;
    let tightMaxX = halfW;
    let tightMinY = -halfH;
    let tightMaxY = halfH;
    let paddedMinX = -halfW - LEAF_PAD_X / 2;
    let paddedMaxX = halfW + LEAF_PAD_X / 2;
    let paddedMinY = -halfH - LEAF_PAD_Y / 2;
    let paddedMaxY = halfH + LEAF_PAD_Y / 2;

    const placedEntries: PlacedNodeEntry[] = [{ id: nodeId, x: 0, y: 0, halfW, halfH }];

    const mergeGroup = (group: PlacedGroupResult) => {
      if (group.entries.length === 0) return;
      placedEntries.push(...group.entries);
      tightMinX = Math.min(tightMinX, group.tightMinX);
      tightMaxX = Math.max(tightMaxX, group.tightMaxX);
      tightMinY = Math.min(tightMinY, group.tightMinY);
      tightMaxY = Math.max(tightMaxY, group.tightMaxY);
      paddedMinX = Math.min(paddedMinX, group.paddedMinX);
      paddedMaxX = Math.max(paddedMaxX, group.paddedMaxX);
      paddedMinY = Math.min(paddedMinY, group.paddedMinY);
      paddedMaxY = Math.max(paddedMaxY, group.paddedMaxY);
    };

    if (isHorizontal) {
      // 1. Orthogonal 'top' & 'bottom' children placed above/below this node
      const topLayouts = byDir.top.map((c) => layoutSubtree(c.id, 'top'));
      const bottomLayouts = byDir.bottom.map((c) => layoutSubtree(c.id, 'bottom'));

      const topGroup = packHorizontalChildren(
        topLayouts,
        (layout) => -halfH - ORTHO_GAP - layout.tightMaxY,
        0,
      );
      const bottomGroup = packHorizontalChildren(
        bottomLayouts,
        (layout) => halfH + ORTHO_GAP - layout.tightMinY,
        0,
      );

      mergeGroup(topGroup);
      mergeGroup(bottomGroup);

      // Core horizontal bounds include this node AND any orthogonal top/bottom branches
      const coreMinX = tightMinX;
      const coreMaxX = tightMaxX;

      // 2. Same-axis forward children (e.g. 'right' children of a 'right' node)
      const forwardLayouts = byDir[primaryDir].map((c) => layoutSubtree(c.id, primaryDir));
      const forwardGroup = packVerticalChildren(
        forwardLayouts,
        (layout) =>
          primaryDir === 'right'
            ? coreMaxX + DEPTH_GAP - layout.tightMinX
            : coreMinX - DEPTH_GAP - layout.tightMaxX,
        0,
      );
      mergeGroup(forwardGroup);

      // 3. Reverse-direction children (rare, placed cleanly on the opposite side)
      const reverseLayouts = byDir[reverseDir].map((c) => layoutSubtree(c.id, reverseDir));
      const reverseGroup = packVerticalChildren(
        reverseLayouts,
        (layout) =>
          reverseDir === 'left'
            ? coreMinX - DEPTH_GAP - layout.tightMaxX
            : coreMaxX + DEPTH_GAP - layout.tightMinX,
        0,
      );
      mergeGroup(reverseGroup);
    } else {
      // Primary axis is vertical ('top' or 'bottom')
      // 1. Orthogonal 'left' & 'right' children placed left/right of this node
      const leftLayouts = byDir.left.map((c) => layoutSubtree(c.id, 'left'));
      const rightLayouts = byDir.right.map((c) => layoutSubtree(c.id, 'right'));

      const leftGroup = packVerticalChildren(
        leftLayouts,
        (layout) => -halfW - ORTHO_GAP - layout.tightMaxX,
        0,
      );
      const rightGroup = packVerticalChildren(
        rightLayouts,
        (layout) => halfW + ORTHO_GAP - layout.tightMinX,
        0,
      );

      mergeGroup(leftGroup);
      mergeGroup(rightGroup);

      const coreMinY = tightMinY;
      const coreMaxY = tightMaxY;

      // 2. Same-axis forward children ('top' or 'bottom')
      const forwardLayouts = byDir[primaryDir].map((c) => layoutSubtree(c.id, primaryDir));
      const forwardGroup = packHorizontalChildren(
        forwardLayouts,
        (layout) =>
          primaryDir === 'top'
            ? coreMinY - DEPTH_GAP - layout.tightMaxY
            : coreMaxY + DEPTH_GAP - layout.tightMinY,
        0,
      );
      mergeGroup(forwardGroup);

      // 3. Reverse-direction children
      const reverseLayouts = byDir[reverseDir].map((c) => layoutSubtree(c.id, reverseDir));
      const reverseGroup = packHorizontalChildren(
        reverseLayouts,
        (layout) =>
          reverseDir === 'bottom'
            ? coreMaxY + DEPTH_GAP - layout.tightMinY
            : coreMinY - DEPTH_GAP - layout.tightMaxY,
        0,
      );
      mergeGroup(reverseGroup);
    }

    return {
      nodes: placedEntries,
      tightMinX,
      tightMaxX,
      tightMinY,
      tightMaxY,
      paddedMinX,
      paddedMaxX,
      paddedMinY,
      paddedMaxY,
    };
  };

  // Partition root's direct children into the 4 cardinal directions
  const rootChildren = (childrenByParent.get(root.id) ?? []).filter((c) => !visited.has(c.id));
  rootChildren.forEach((c) => visited.add(c.id));

  const rootBuckets: Record<BranchDirection, MindMapNode[]> = {
    right: [],
    left: [],
    top: [],
    bottom: [],
  };
  for (const child of rootChildren) {
    const dir = child.direction ?? 'right';
    rootBuckets[dir].push(child);
  }

  const rootBounds = boundsById.get(root.id) ?? { width: 184, height: 64 };
  const rootHalfW = rootBounds.width / 2;
  const rootHalfH = rootBounds.height / 2;

  const rightLayouts = rootBuckets.right.map((c) => layoutSubtree(c.id, 'right'));
  const leftLayouts = rootBuckets.left.map((c) => layoutSubtree(c.id, 'left'));
  const topLayouts = rootBuckets.top.map((c) => layoutSubtree(c.id, 'top'));
  const bottomLayouts = rootBuckets.bottom.map((c) => layoutSubtree(c.id, 'bottom'));

  // Place right and left primary trees symmetrically around root.y
  const rightGroup = packVerticalChildren(
    rightLayouts,
    (layout) => root.x + rootHalfW + DEPTH_GAP - layout.tightMinX,
    root.y,
  );
  const leftGroup = packVerticalChildren(
    leftLayouts,
    (layout) => root.x - rootHalfW - DEPTH_GAP - layout.tightMaxX,
    root.y,
  );

  const sideNodes: readonly PlacedNodeEntry[] = [...rightGroup.entries, ...leftGroup.entries];

  // Place top tree centered around root.x, shifting upward only if it intersects side trees
  const topGroup = packHorizontalChildren(
    topLayouts,
    (layout) => root.y - rootHalfH - DEPTH_GAP - layout.tightMaxY,
    root.x,
  );
  let topUpShift = 0;
  for (const t of topGroup.entries) {
    for (const s of sideNodes) {
      const xOverlap =
        t.x + t.halfW + QUADRANT_CLEARANCE > s.x - s.halfW &&
        t.x - t.halfW - QUADRANT_CLEARANCE < s.x + s.halfW;
      if (xOverlap) {
        const needed = t.y + t.halfH + QUADRANT_CLEARANCE - (s.y - s.halfH);
        if (needed > topUpShift) {
          topUpShift = needed;
        }
      }
    }
  }

  // Place bottom tree centered around root.x, shifting downward only if it intersects side trees
  const bottomGroup = packHorizontalChildren(
    bottomLayouts,
    (layout) => root.y + rootHalfH + DEPTH_GAP - layout.tightMinY,
    root.x,
  );
  let bottomDownShift = 0;
  for (const b of bottomGroup.entries) {
    for (const s of sideNodes) {
      const xOverlap =
        b.x + b.halfW + QUADRANT_CLEARANCE > s.x - s.halfW &&
        b.x - b.halfW - QUADRANT_CLEARANCE < s.x + s.halfW;
      if (xOverlap) {
        const needed = s.y + s.halfH - (b.y - b.halfH - QUADRANT_CLEARANCE);
        if (needed > bottomDownShift) {
          bottomDownShift = needed;
        }
      }
    }
  }

  const finalPosMap = new Map<string, { readonly x: number; readonly y: number }>();
  finalPosMap.set(root.id, { x: Math.round(root.x), y: Math.round(root.y) });

  for (const entry of sideNodes) {
    finalPosMap.set(entry.id, { x: Math.round(entry.x), y: Math.round(entry.y) });
  }
  for (const entry of topGroup.entries) {
    finalPosMap.set(entry.id, {
      x: Math.round(entry.x),
      y: Math.round(entry.y - topUpShift),
    });
  }
  for (const entry of bottomGroup.entries) {
    finalPosMap.set(entry.id, {
      x: Math.round(entry.x),
      y: Math.round(entry.y + bottomDownShift),
    });
  }

  return nodes.map((node) => {
    const pos = finalPosMap.get(node.id);
    if (!pos) return node;
    if (node.x === pos.x && node.y === pos.y) return node;
    return { ...node, x: pos.x, y: pos.y };
  });
}

/**
 * Adds a new branch node in the specified direction ('top' | 'right' | 'bottom' | 'left')
 * and runs the recursive subtree-extent layout engine so branches across all depths
 * spread cleanly with zero node overlap.
 */
export function addBalancedBranchNode(
  nodes: readonly MindMapNode[],
  parentId: string,
  direction: BranchDirection,
  initialText?: string,
  textColor?: string,
): { readonly nextNodes: readonly MindMapNode[]; readonly newNodeId: string } {
  const parent = nodes.find((n) => n.id === parentId);
  if (!parent) {
    return { nextNodes: nodes, newNodeId: '' };
  }

  const newNodeId = `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const newNode: MindMapNode = {
    id: newNodeId,
    text: initialText ?? APP_COPY.defaultChildNodeText,
    x: parent.x,
    y: parent.y,
    parentId,
    direction,
    fontSize: Math.max(16, parent.fontSize - 2),
    textColor: textColor ?? parent.textColor,
  };

  const nextNodes = rebalanceMindMapTree([...nodes, newNode]);
  return {
    nextNodes,
    newNodeId,
  };
}

/**
 * Deletes a node and its entire descendant subtree, removes any attached relations,
 * and rebalances remaining branches cleanly.
 */
export function deleteNodeAndSubtree(
  mindMap: SubjectMindMap,
  nodeId: string,
): SubjectMindMap {
  const target = mindMap.nodes.find((n) => n.id === nodeId);
  if (!target || target.isRoot) return mindMap;

  const toRemove = collectDescendantIds(mindMap.nodes, nodeId);
  toRemove.add(nodeId);

  const remainingNodes = mindMap.nodes.filter((n) => !toRemove.has(n.id));
  return {
    ...mindMap,
    nodes: rebalanceMindMapTree(remainingNodes),
    relations: mindMap.relations.filter(
      (r) => !toRemove.has(r.sourceId) && !toRemove.has(r.targetId),
    ),
  };
}

/**
 * Computes a calligraphic tapered-feeling cubic Bezier path between parent and child.
 */
export function getBranchBezierPath(parent: MindMapNode, child: MindMapNode): string {
  const dx = child.x - parent.x;
  const dy = child.y - parent.y;

  if (child.direction === 'top' || child.direction === 'bottom') {
    const cp1x = parent.x;
    const cp1y = parent.y + dy * 0.52;
    const cp2x = child.x;
    const cp2y = child.y - dy * 0.45;
    return `M ${parent.x} ${parent.y} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${child.x} ${child.y}`;
  }

  const cp1x = parent.x + dx * 0.48;
  const cp1y = parent.y;
  const cp2x = child.x - dx * 0.44;
  const cp2y = child.y;
  return `M ${parent.x} ${parent.y} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${child.x} ${child.y}`;
}

/**
 * Computes quadratic Bezier path and label anchor positioned BELOW the curve midpoint.
 */
export function getRelationCurveGeometry(
  source: MindMapNode,
  target: MindMapNode,
  curveOffset: number,
  customOffsets?: {
    readonly controlOffsetX?: number;
    readonly controlOffsetY?: number;
    readonly labelOffsetX?: number;
    readonly labelOffsetY?: number;
  },
): {
  readonly path: string;
  readonly controlX: number;
  readonly controlY: number;
  readonly controlOffsetX: number;
  readonly controlOffsetY: number;
  readonly midX: number;
  readonly midY: number;
  readonly labelX: number;
  readonly labelY: number;
  readonly labelOffsetX: number;
  readonly labelOffsetY: number;
} {
  const mx = (source.x + target.x) / 2;
  const my = (source.y + target.y) / 2;
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  const resolvedControlOffsetX =
    typeof customOffsets?.controlOffsetX === 'number'
      ? customOffsets.controlOffsetX
      : nx * curveOffset;
  const resolvedControlOffsetY =
    typeof customOffsets?.controlOffsetY === 'number'
      ? customOffsets.controlOffsetY
      : ny * curveOffset;

  const cx = mx + resolvedControlOffsetX;
  const cy = my + resolvedControlOffsetY;

  // Exact point on quadratic Bezier at t = 0.5
  const midX = 0.25 * source.x + 0.5 * cx + 0.25 * target.x;
  const midY = 0.25 * source.y + 0.5 * cy + 0.25 * target.y;

  // For predominantly vertical relations, center label vertically at midY so it stays cleanly clear of lower sibling nodes
  const isPredominantlyVertical = Math.abs(dy) > Math.abs(dx) * 1.15;
  const defaultLabelOffsetY = isPredominantlyVertical ? 0 : 26;

  const resolvedLabelOffsetX =
    typeof customOffsets?.labelOffsetX === 'number' ? customOffsets.labelOffsetX : 0;
  const resolvedLabelOffsetY =
    typeof customOffsets?.labelOffsetY === 'number'
      ? customOffsets.labelOffsetY
      : defaultLabelOffsetY;

  return {
    path: `M ${source.x} ${source.y} Q ${cx} ${cy} ${target.x} ${target.y}`,
    controlX: cx,
    controlY: cy,
    controlOffsetX: resolvedControlOffsetX,
    controlOffsetY: resolvedControlOffsetY,
    midX,
    midY,
    labelX: midX + resolvedLabelOffsetX,
    labelY: midY + resolvedLabelOffsetY,
    labelOffsetX: resolvedLabelOffsetX,
    labelOffsetY: resolvedLabelOffsetY,
  };
}

export interface OutlineSection {
  readonly heading: string;
  readonly points: readonly string[];
}

/**
 * Lays out an extracted PDF outline evenly across 4 directions with auto relations.
 */
export function layoutOutlineToMindMap(
  title: string,
  sections: readonly OutlineSection[],
): SubjectMindMap {
  const rootId = `node-pdf-root-${Date.now()}`;
  let nodes: readonly MindMapNode[] = [
    {
      id: rootId,
      text: title.slice(0, 26) || '文獻核心脈絡',
      x: 0,
      y: 0,
      parentId: null,
      direction: null,
      fontSize: 26,
      textColor: '#1E1D1B',
      isRoot: true,
    },
  ];

  const sectionColors = ['#346273', '#B33A2B', '#3B6B52', '#8C5332', '#9E731F', '#5A466B'];
  const dirs: readonly BranchDirection[] = ['right', 'left', 'bottom', 'top'];
  const sectionNodeIds: string[] = [];

  sections.slice(0, 6).forEach((sec, secIdx) => {
    const dir = dirs[secIdx % dirs.length];
    const color = sectionColors[secIdx % sectionColors.length];
    const res = addBalancedBranchNode(nodes, rootId, dir, sec.heading.slice(0, 24), color);
    nodes = res.nextNodes;
    const secNodeId = res.newNodeId;
    sectionNodeIds.push(secNodeId);

    sec.points.slice(0, 3).forEach((pt) => {
      const childRes = addBalancedBranchNode(nodes, secNodeId, dir, pt.slice(0, 28), '#1E1D1B');
      nodes = childRes.nextNodes;
    });
  });

  const relations: MindMapRelation[] = [];
  if (sectionNodeIds.length >= 2) {
    relations.push({
      id: `rel-ai-${Date.now()}-1`,
      sourceId: sectionNodeIds[0],
      targetId: sectionNodeIds[1],
      label: '核心概念互為支撐',
      curveOffset: -64,
      color: '#B33A2B',
    });
  }
  if (sectionNodeIds.length >= 3) {
    relations.push({
      id: `rel-ai-${Date.now()}-2`,
      sourceId: sectionNodeIds[0],
      targetId: sectionNodeIds[2],
      label: '進階延伸與實作應用',
      curveOffset: 58,
      color: '#346273',
    });
  }

  return {
    nodes,
    relations,
    images: [],
    strokes: [],
  };
}
