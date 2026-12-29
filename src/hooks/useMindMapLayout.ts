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
 * font size, root styling, explicit user-resized width/height, and line-wrapping.
 */
export function estimateNodeBounds(node: MindMapNode): NodeBounds {
  const rawText = (node.text || APP_COPY.defaultRootNodeText).trim() || APP_COPY.defaultRootNodeText;
  const fontSize = Math.max(14, node.fontSize || 18);
  const hasCustomW = typeof node.width === 'number' && node.width > 0;
  const hasCustomH = typeof node.height === 'number' && node.height > 0;
  const minW = node.isRoot ? 184 : 156;
  const maxW = 280;
  const padX = node.isRoot ? 48 : 40;

  const lines = rawText.split('\n');
  const longestLineLen = lines.reduce((m, line) => Math.max(m, Array.from(line).length), 1);
  const rawTextWidth = longestLineLen * fontSize;
  const rawW = rawTextWidth + padX;
  const estW = hasCustomW
    ? Math.max(96, Math.round(node.width!))
    : Math.max(minW, Math.min(maxW, Math.ceil(rawW)));

  const innerMaxWidth = Math.max(56, estW - padX);
  const estimatedLines = lines.reduce((sum, line) => {
    const len = Math.max(1, Array.from(line).length);
    const lineWidth = len * fontSize;
    return sum + Math.max(1, Math.ceil((lineWidth * 1.06) / innerMaxWidth));
  }, 0);
  const singleLineH = Math.max(54, Math.ceil(fontSize * 1.5 + 32));
  const estH =
    estimatedLines > 1
      ? Math.max(singleLineH, Math.ceil(estimatedLines * fontSize * 1.48 + 28))
      : singleLineH;

  return {
    width: estW,
    height: hasCustomH ? Math.max(40, Math.round(node.height!)) : estH,
  };
}

export function collectDescendantIds(nodes: readonly MindMapNode[], rootId: string): Set<string> {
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

export function findRootNodeId(nodes: readonly MindMapNode[], nodeId: string): string | null {
  const nodeMap = new Map<string, MindMapNode>();
  for (const n of nodes) nodeMap.set(n.id, n);
  let cursor = nodeMap.get(nodeId);
  const seen = new Set<string>();
  while (cursor) {
    if (seen.has(cursor.id)) return cursor.id;
    seen.add(cursor.id);
    if (!cursor.parentId || !nodeMap.has(cursor.parentId)) {
      return cursor.id;
    }
    cursor = nodeMap.get(cursor.parentId);
  }
  return null;
}

/**
 * Recursively computes non-overlapping subtree layouts across all 4 cardinal
 * directions and arbitrary depths (level 1, 2, 3, 4+), including orthogonal
 * child branches, supporting multiple independent core/root trees on the same canvas.
 */
export function rebalanceMindMapTree(
  nodes: readonly MindMapNode[],
  targetRootId?: string | null,
): readonly MindMapNode[] {
  if (nodes.length <= 1) return nodes;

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

  const allRoots = nodes.filter(
    (n) => n.isRoot || n.parentId === null || !nodeMap.has(n.parentId),
  );
  const rootsToLayout = targetRootId
    ? allRoots.filter((r) => r.id === targetRootId)
    : allRoots.length > 0
      ? allRoots
      : [nodes[0]];

  if (rootsToLayout.length === 0) return nodes;

  const visited = new Set<string>();
  const finalPosMap = new Map<string, { readonly x: number; readonly y: number }>();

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

  for (const root of rootsToLayout) {
    if (visited.has(root.id)) continue;
    visited.add(root.id);

    // Partition each root's direct children into the 4 cardinal directions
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
  }

  return nodes.map((node) => {
    const pos = finalPosMap.get(node.id);
    if (!pos) return node;
    if (node.x === pos.x && node.y === pos.y) return node;
    return { ...node, x: pos.x, y: pos.y };
  });
}

/**
 * Adds a brand-new independent core/root node near (preferredX, preferredY),
 * spiraling outward gently if an existing node occupies the exact spot.
 */
export function addCoreRootNode(
  nodes: readonly MindMapNode[],
  preferredX: number,
  preferredY: number,
  textColor?: string,
  fontSize = 24,
  nodeColor?: string,
): { readonly nextNodes: readonly MindMapNode[]; readonly newNodeId: string } {
  const newNodeId = `node-root-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  let candidateX = Math.round(preferredX);
  let candidateY = Math.round(preferredY);

  const isSpotOccupied = (cx: number, cy: number): boolean =>
    nodes.some((n) => {
      const b = estimateNodeBounds(n);
      return Math.abs(n.x - cx) < b.width * 0.65 + 72 && Math.abs(n.y - cy) < b.height * 0.65 + 48;
    });

  if (isSpotOccupied(candidateX, candidateY)) {
    const candidateOffsets: readonly (readonly [number, number])[] = [
      [0, 220],
      [280, 0],
      [-280, 0],
      [0, -220],
      [260, 200],
      [-260, 200],
      [260, -200],
      [-260, -200],
      [0, 400],
      [440, 0],
      [-440, 0],
    ];
    let placed = false;
    for (const [ox, oy] of candidateOffsets) {
      const tx = Math.round(preferredX + ox);
      const ty = Math.round(preferredY + oy);
      if (!isSpotOccupied(tx, ty)) {
        candidateX = tx;
        candidateY = ty;
        placed = true;
        break;
      }
    }
    if (!placed) {
      const step = (nodes.filter((n) => n.isRoot || n.parentId === null).length % 6) + 1;
      candidateX = Math.round(preferredX + step * 76);
      candidateY = Math.round(preferredY + step * 68);
    }
  }

  const newRoot: MindMapNode = {
    id: newNodeId,
    text: APP_COPY.defaultRootNodeText,
    x: candidateX,
    y: candidateY,
    parentId: null,
    direction: null,
    fontSize: Math.max(20, fontSize),
    textColor: textColor ?? '#1E1D1B',
    ...(nodeColor ? { nodeColor } : {}),
    isRoot: true,
  };

  return {
    nextNodes: [...nodes, newRoot],
    newNodeId,
  };
}

interface RelativeSubtreeBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly descendantIds: Set<string>;
}

/**
 * Measures the actual rendered bounding box of a node AND all of its current descendants
 * relative to the node's own (x, y) center.
 */
function measureRelativeSubtreeBounds(
  nodes: readonly MindMapNode[],
  rootNode: MindMapNode,
): RelativeSubtreeBounds {
  const descendantIds = collectDescendantIds(nodes, rootNode.id);
  const rootBounds = estimateNodeBounds(rootNode);
  let minX = -rootBounds.width / 2;
  let maxX = rootBounds.width / 2;
  let minY = -rootBounds.height / 2;
  let maxY = rootBounds.height / 2;

  if (descendantIds.size > 0) {
    for (const n of nodes) {
      if (!descendantIds.has(n.id)) continue;
      const b = estimateNodeBounds(n);
      const rx = n.x - rootNode.x;
      const ry = n.y - rootNode.y;
      minX = Math.min(minX, rx - b.width / 2);
      maxX = Math.max(maxX, rx + b.width / 2);
      minY = Math.min(minY, ry - b.height / 2);
      maxY = Math.max(maxY, ry + b.height / 2);
    }
  }

  return { minX, maxX, minY, maxY, descendantIds };
}

/**
 * Determines whether a direct child was manually dragged away by the user
 * (either explicitly flagged with `userPositioned` or clearly displaced off its natural axis).
 */
export function getOppositeDirection(direction: BranchDirection): BranchDirection {
  switch (direction) {
    case 'right':
      return 'left';
    case 'left':
      return 'right';
    case 'bottom':
      return 'top';
    case 'top':
      return 'bottom';
  }
}

interface MeasuredSiblingItem {
  readonly node: MindMapNode;
  readonly bounds: NodeBounds;
  readonly subtree: RelativeSubtreeBounds;
}

/**
 * Computes ideal unrounded slot positions for an ordered list of siblings in `direction`
 * relative to `parent`, returning both each sibling's slot base and total axis span.
 */
function computeSiblingSlotBases(
  parent: MindMapNode,
  parentHalfW: number,
  parentHalfH: number,
  direction: BranchDirection,
  items: readonly MeasuredSiblingItem[],
  fanGap: number,
): Map<string, { readonly x: number; readonly y: number }> {
  const bases = new Map<string, { readonly x: number; readonly y: number }>();
  if (items.length === 0) return bases;

  const isHorizontal = direction === 'right' || direction === 'left';
  const spans = items.map((m) =>
    isHorizontal
      ? Math.max(m.bounds.height, m.subtree.maxY - m.subtree.minY)
      : Math.max(m.bounds.width, m.subtree.maxX - m.subtree.minX),
  );
  const totalSpan =
    spans.reduce((sum, s) => sum + s, 0) + Math.max(0, items.length - 1) * fanGap;

  let cursor = (isHorizontal ? parent.y : parent.x) - totalSpan / 2;

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const halfW = item.bounds.width / 2;
    const halfH = item.bounds.height / 2;

    let baseX: number;
    let baseY: number;

    if (direction === 'right') {
      const leftExtent = Math.max(halfW, -item.subtree.minX);
      baseX = parent.x + parentHalfW + DEPTH_GAP + leftExtent;
      baseY = cursor - item.subtree.minY;
    } else if (direction === 'left') {
      const rightExtent = Math.max(halfW, item.subtree.maxX);
      baseX = parent.x - parentHalfW - DEPTH_GAP - rightExtent;
      baseY = cursor - item.subtree.minY;
    } else if (direction === 'bottom') {
      const topExtent = Math.max(halfH, -item.subtree.minY);
      baseX = cursor - item.subtree.minX;
      baseY = parent.y + parentHalfH + DEPTH_GAP + topExtent;
    } else {
      const bottomExtent = Math.max(halfH, item.subtree.maxY);
      baseX = cursor - item.subtree.minX;
      baseY = parent.y - parentHalfH - DEPTH_GAP - bottomExtent;
    }

    bases.set(item.node.id, { x: baseX, y: baseY });
    cursor += spans[i] + fanGap;
  }

  return bases;
}

/**
 * Differentially expands siblings of `parentId` in `direction` by comparing their ideal slot
 * positions before (`beforeNodes`) and after (`afterNodes`) a branch addition.
 *
 * Because every existing sibling moves ONLY by `(nextBase - prevBase)` from its actual current
 * `(x, y)`, fresh trees fan symmetrically around `parent` while manually dragged, resized,
 * legacy, or previously collision-nudged nodes preserve their exact relative positions without
 * ever snapping back or colliding with neighboring siblings.
 */
function spreadAutoSiblingsInDirection(
  afterNodes: readonly MindMapNode[],
  beforeNodes: readonly MindMapNode[],
  parentId: string,
  direction: BranchDirection,
  newlyAddedId?: string,
): readonly MindMapNode[] {
  const parent = afterNodes.find((n) => n.id === parentId);
  if (!parent) return afterNodes;
  const prevParent = beforeNodes.find((n) => n.id === parentId) ?? parent;

  const sameDirChildren = afterNodes.filter(
    (n) => n.parentId === parentId && (n.direction ?? direction) === direction,
  );
  if (sameDirChildren.length === 0) return afterNodes;

  const parentBounds = estimateNodeBounds(parent);
  const parentHalfW = parentBounds.width / 2;
  const parentHalfH = parentBounds.height / 2;
  const prevParentBounds = estimateNodeBounds(prevParent);
  const prevParentHalfW = prevParentBounds.width / 2;
  const prevParentHalfH = prevParentBounds.height / 2;
  const isHorizontal = direction === 'right' || direction === 'left';
  const FAN_GAP = isHorizontal ? 26 : 30;

  const beforeNodeMap = new Map<string, MindMapNode>();
  for (const n of beforeNodes) {
    beforeNodeMap.set(n.id, n);
  }

  // Preserve visual top-to-bottom (or left-to-right) ordering of existing siblings
  // using their pre-expansion coordinates so order stays stable across ancestor passes.
  const orderedSiblings = [...sameDirChildren].sort((a, b) => {
    if (a.id === newlyAddedId) return 1;
    if (b.id === newlyAddedId) return -1;
    const prevA = beforeNodeMap.get(a.id) ?? a;
    const prevB = beforeNodeMap.get(b.id) ?? b;
    return isHorizontal ? prevA.y - prevB.y : prevA.x - prevB.x;
  });

  const afterMeasured: MeasuredSiblingItem[] = orderedSiblings.map((sib) => ({
    node: sib,
    bounds: estimateNodeBounds(sib),
    subtree: measureRelativeSubtreeBounds(afterNodes, sib),
  }));

  const beforeMeasured: MeasuredSiblingItem[] = [];
  for (const sib of orderedSiblings) {
    if (sib.id === newlyAddedId) continue;
    const prevSib = beforeNodeMap.get(sib.id);
    if (!prevSib) continue;
    beforeMeasured.push({
      node: prevSib,
      bounds: estimateNodeBounds(prevSib),
      subtree: measureRelativeSubtreeBounds(beforeNodes, prevSib),
    });
  }

  const prevBases = computeSiblingSlotBases(
    prevParent,
    prevParentHalfW,
    prevParentHalfH,
    direction,
    beforeMeasured,
    FAN_GAP,
  );
  const nextBases = computeSiblingSlotBases(
    parent,
    parentHalfW,
    parentHalfH,
    direction,
    afterMeasured,
    FAN_GAP,
  );

  // Move every existing sibling strictly by its incremental slot delta (nextBase - prevBase).
  const targets = new Map<string, { x: number; y: number }>();
  const existingAfter = afterMeasured.filter((m) => m.node.id !== newlyAddedId);

  for (const item of existingAfter) {
    const prevBase = prevBases.get(item.node.id);
    const nextBase = nextBases.get(item.node.id);
    const dx = prevBase && nextBase ? Math.round(nextBase.x - prevBase.x) : 0;
    const dy = prevBase && nextBase ? Math.round(nextBase.y - prevBase.y) : 0;
    targets.set(item.node.id, {
      x: Math.round(item.node.x + dx),
      y: Math.round(item.node.y + dy),
    });
  }

  // Place newlyAddedId cleanly after the last existing sibling (identical to nextBase on
  // unmoved trees, and naturally continuing the group when existing siblings were dragged).
  if (newlyAddedId && nextBases.has(newlyAddedId)) {
    const newItem = afterMeasured.find((m) => m.node.id === newlyAddedId);
    const basePos = nextBases.get(newlyAddedId)!;
    if (newItem) {
      const newSubMinX = newItem.subtree.minX;
      const newSubMaxX = newItem.subtree.maxX;
      const newSubMinY = newItem.subtree.minY;
      const newSubMaxY = newItem.subtree.maxY;
      const newSubCenterOffsetX = (newSubMinX + newSubMaxX) / 2;
      const newSubCenterOffsetY = (newSubMinY + newSubMaxY) / 2;
      const newSubHalfW = (newSubMaxX - newSubMinX) / 2;
      const newSubHalfH = (newSubMaxY - newSubMinY) / 2;

      let candidateX = Math.round(basePos.x);
      let candidateY = Math.round(basePos.y);

      if (existingAfter.length > 0) {
        const lastExisting = existingAfter[existingAfter.length - 1];
        const lastTarget = targets.get(lastExisting.node.id);
        if (lastTarget) {
          if (isHorizontal) {
            candidateY = Math.round(
              lastTarget.y + lastExisting.subtree.maxY + FAN_GAP - newSubMinY,
            );
          } else {
            candidateX = Math.round(
              lastTarget.x + lastExisting.subtree.maxX + FAN_GAP - newSubMinX,
            );
          }
        }
      }

      // Collect all collision boxes: every non-group obstacle + every existing sibling & descendant
      // at their post-delta positions so the newly added (or reparented) subtree never overlaps anything.
      const movedGroupIds = new Set<string>();
      const existingDeltaById = new Map<string, { readonly dx: number; readonly dy: number }>();
      for (const item of afterMeasured) {
        movedGroupIds.add(item.node.id);
        item.subtree.descendantIds.forEach((d) => movedGroupIds.add(d));
        if (item.node.id !== newlyAddedId) {
          const target = targets.get(item.node.id);
          const dx = target ? target.x - item.node.x : 0;
          const dy = target ? target.y - item.node.y : 0;
          existingDeltaById.set(item.node.id, { dx, dy });
          item.subtree.descendantIds.forEach((d) => existingDeltaById.set(d, { dx, dy }));
        }
      }

      const collisionBoxes: {
        readonly x: number;
        readonly y: number;
        readonly halfW: number;
        readonly halfH: number;
      }[] = [];

      for (const n of afterNodes) {
        if (n.id === newlyAddedId || newItem.subtree.descendantIds.has(n.id)) continue;
        const b = estimateNodeBounds(n);
        if (!movedGroupIds.has(n.id)) {
          collisionBoxes.push({ x: n.x, y: n.y, halfW: b.width / 2, halfH: b.height / 2 });
        } else {
          const d = existingDeltaById.get(n.id);
          collisionBoxes.push({
            x: n.x + (d?.dx ?? 0),
            y: n.y + (d?.dy ?? 0),
            halfW: b.width / 2,
            halfH: b.height / 2,
          });
        }
      }

      const PAD_X = 20;
      const PAD_Y = 18;
      const hitsObstacle = (cx: number, cy: number): boolean => {
        const subCx = cx + newSubCenterOffsetX;
        const subCy = cy + newSubCenterOffsetY;
        for (const box of collisionBoxes) {
          if (
            Math.abs(box.x - subCx) < box.halfW + newSubHalfW + PAD_X &&
            Math.abs(box.y - subCy) < box.halfH + newSubHalfH + PAD_Y
          ) {
            return true;
          }
        }
        return false;
      };

      if (hitsObstacle(candidateX, candidateY)) {
        const fanStep = isHorizontal
          ? Math.max(72, newSubHalfH * 2 + FAN_GAP)
          : Math.max(180, newSubHalfW * 2 + FAN_GAP);
        const depthStep = isHorizontal
          ? Math.max(180, newItem.bounds.width + DEPTH_GAP)
          : Math.max(78, newItem.bounds.height + FAN_GAP);
        const depthSign = direction === 'right' || direction === 'bottom' ? 1 : -1;

        let resolved = false;
        const tryFanRange = (startK: number, endK: number) => {
          for (let k = startK; k <= endK; k += 1) {
            const candA = isHorizontal
              ? { x: candidateX, y: Math.round(candidateY + k * fanStep) }
              : { x: Math.round(candidateX + k * fanStep), y: candidateY };
            if (!hitsObstacle(candA.x, candA.y)) {
              candidateX = candA.x;
              candidateY = candA.y;
              resolved = true;
              return;
            }
            const candB = isHorizontal
              ? { x: candidateX, y: Math.round(candidateY - k * fanStep) }
              : { x: Math.round(candidateX - k * fanStep), y: candidateY };
            if (!hitsObstacle(candB.x, candB.y)) {
              candidateX = candB.x;
              candidateY = candB.y;
              resolved = true;
              return;
            }
          }
        };

        // 1. Prefer a small local nudge along the same sibling column/row
        tryFanRange(1, 2);
        // 2. If squeezed between neighboring quadrants (e.g. bottom vs left/right trees),
        //    step cleanly outward along the branch direction instead of leaping sideways
        if (!resolved) {
          for (let d = 1; d <= 6; d += 1) {
            const candOut = isHorizontal
              ? { x: Math.round(candidateX + depthSign * d * depthStep), y: candidateY }
              : { x: candidateX, y: Math.round(candidateY + depthSign * d * depthStep) };
            if (!hitsObstacle(candOut.x, candOut.y)) {
              candidateX = candOut.x;
              candidateY = candOut.y;
              resolved = true;
              break;
            }
          }
        }
        // 3. Fallback extended fan-axis search
        if (!resolved) {
          tryFanRange(3, 20);
        }
      }

      targets.set(newlyAddedId, { x: candidateX, y: candidateY });
    }
  }

  // Apply rigid (dx, dy) deltas to each sibling AND all of its descendants.
  const deltaById = new Map<string, { readonly dx: number; readonly dy: number }>();
  for (const item of afterMeasured) {
    const target = targets.get(item.node.id);
    if (!target) continue;
    const dx = target.x - item.node.x;
    const dy = target.y - item.node.y;
    if (dx === 0 && dy === 0) continue;
    deltaById.set(item.node.id, { dx, dy });
    item.subtree.descendantIds.forEach((descId) => {
      deltaById.set(descId, { dx, dy });
    });
  }

  if (deltaById.size === 0) return afterNodes;

  return afterNodes.map((n) => {
    const delta = deltaById.get(n.id);
    if (!delta) return n;
    return {
      ...n,
      x: Math.round(n.x + delta.dx),
      y: Math.round(n.y + delta.dy),
    };
  });
}

/**
 * Collision-only ancestor clearance: keeps `anchorChildId` (the branch the user just expanded)
 * completely stationary and pushes neighboring siblings of `ancestorParentId` in `direction`
 * ONLY when their 2D subtree bounding boxes would actually collide (or fall closer than FAN_GAP).
 *
 * When there is open space (zero siblings or wide manual spacing or non-overlapping cross-axis),
 * ZERO nodes move — preventing unrelated branches or the active node itself from jumping.
 */
function resolveAncestorSiblingOverlap(
  nodes: readonly MindMapNode[],
  ancestorParentId: string,
  direction: BranchDirection,
  anchorChildId: string,
): readonly MindMapNode[] {
  const sameDirChildren = nodes.filter(
    (n) => n.parentId === ancestorParentId && (n.direction ?? direction) === direction,
  );
  // Nothing to collide with when there are 0 or 1 children in this direction
  if (sameDirChildren.length <= 1) return nodes;

  const isHorizontal = direction === 'right' || direction === 'left';
  const FAN_GAP = isHorizontal ? 26 : 30;
  const CROSS_PAD = 12;

  const ordered = [...sameDirChildren].sort((a, b) => (isHorizontal ? a.y - b.y : a.x - b.x));
  const anchorIdx = ordered.findIndex((n) => n.id === anchorChildId);
  if (anchorIdx < 0) return nodes;

  const items = ordered.map((sib) => {
    const sub = measureRelativeSubtreeBounds(nodes, sib);
    return {
      node: sib,
      descendantIds: sub.descendantIds,
      minFan: isHorizontal ? sib.y + sub.minY : sib.x + sub.minX,
      maxFan: isHorizontal ? sib.y + sub.maxY : sib.x + sub.maxX,
      minCross: isHorizontal ? sib.x + sub.minX : sib.y + sub.minY,
      maxCross: isHorizontal ? sib.x + sub.maxX : sib.y + sub.maxY,
      shift: 0,
    };
  });

  const crossesOverlap = (a: (typeof items)[number], b: (typeof items)[number]): boolean =>
    a.maxCross + CROSS_PAD > b.minCross && a.minCross - CROSS_PAD < b.maxCross;

  // Walk backward (up / left) from anchorIdx: push earlier siblings away ONLY if colliding in 2D
  for (let i = anchorIdx - 1; i >= 0; i -= 1) {
    const curr = items[i];
    let requiredShift = 0;
    for (let j = i + 1; j <= anchorIdx; j += 1) {
      const settled = items[j];
      if (!crossesOverlap(curr, settled)) continue;
      const settledMin = settled.minFan + settled.shift;
      const currMax = curr.maxFan + requiredShift;
      const overlap = currMax + FAN_GAP - settledMin;
      if (overlap > 0) {
        requiredShift -= overlap;
      }
    }
    curr.shift = Math.round(requiredShift);
  }

  // Walk forward (down / right) from anchorIdx: push later siblings away ONLY if colliding in 2D
  for (let i = anchorIdx + 1; i < items.length; i += 1) {
    const curr = items[i];
    let requiredShift = 0;
    for (let j = anchorIdx; j < i; j += 1) {
      const settled = items[j];
      if (!crossesOverlap(curr, settled)) continue;
      const settledMax = settled.maxFan + settled.shift;
      const currMin = curr.minFan + requiredShift;
      const overlap = settledMax + FAN_GAP - currMin;
      if (overlap > 0) {
        requiredShift += overlap;
      }
    }
    curr.shift = Math.round(requiredShift);
  }

  const deltaById = new Map<string, { readonly dx: number; readonly dy: number }>();
  for (const item of items) {
    if (item.shift === 0) continue;
    const delta = isHorizontal ? { dx: 0, dy: item.shift } : { dx: item.shift, dy: 0 };
    deltaById.set(item.node.id, delta);
    item.descendantIds.forEach((descId) => {
      deltaById.set(descId, delta);
    });
  }

  if (deltaById.size === 0) return nodes;

  return nodes.map((n) => {
    const delta = deltaById.get(n.id);
    if (!delta) return n;
    return {
      ...n,
      x: Math.round(n.x + delta.dx),
      y: Math.round(n.y + delta.dy),
    };
  });
}

const DEFAULT_BRANCH_FONT_SIZE = 22;

/**
 * Resolves the initial font size for a newly created child node:
 * Uniformly starts at 22px so every newly added child branch has consistent, comfortable legibility.
 */
export function resolveChildFontSize(_parent: MindMapNode): number {
  return DEFAULT_BRANCH_FONT_SIZE;
}

/**
 * Adds a new branch node in the specified direction ('top' | 'right' | 'bottom' | 'left').
 * Fans direct siblings evenly around `parentId`, then checks ancestor levels ONLY for real 2D
 * subtree collisions so nothing moves unnecessarily when there is open space.
 */
export function addBalancedBranchNode(
  nodes: readonly MindMapNode[],
  parentId: string,
  direction: BranchDirection,
  initialText?: string,
  textColor?: string,
  nodeColor?: string,
  rebalance = false,
): { readonly nextNodes: readonly MindMapNode[]; readonly newNodeId: string } {
  const parent = nodes.find((n) => n.id === parentId);
  if (!parent) {
    return { nextNodes: nodes, newNodeId: '' };
  }

  const newNodeId = `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const draftNode: MindMapNode = {
    id: newNodeId,
    text: initialText ?? APP_COPY.defaultChildNodeText,
    x: parent.x,
    y: parent.y,
    parentId,
    direction,
    fontSize: resolveChildFontSize(parent),
    textColor: textColor ?? parent.textColor,
    ...(nodeColor ? { nodeColor } : {}),
  };

  const withNewNode: readonly MindMapNode[] = [...nodes, draftNode];

  if (rebalance) {
    const affectedRootId = findRootNodeId(withNewNode, parentId);
    const nextNodes = rebalanceMindMapTree(withNewNode, affectedRootId);
    return { nextNodes, newNodeId };
  }

  // 1. Differentially fan this parent's direct siblings in `direction` while preserving relative positions
  let nextNodes = spreadAutoSiblingsInDirection(
    withNewNode,
    nodes,
    parentId,
    direction,
    newNodeId,
  );

  // 2. Walk up through ancestors pushing neighboring subtrees ONLY when an actual 2D collision occurs
  let currentId: string | null = parentId;
  let guard = 0;
  while (currentId && guard < 8) {
    guard += 1;
    const currNode = nextNodes.find((n) => n.id === currentId);
    if (!currNode || !currNode.parentId || !currNode.direction) break;
    nextNodes = resolveAncestorSiblingOverlap(
      nextNodes,
      currNode.parentId,
      currNode.direction,
      currNode.id,
    );
    currentId = currNode.parentId;
  }

  return {
    nextNodes,
    newNodeId,
  };
}

/**
 * Inserts a brand-new intermediate parent node cleanly between `childId` and its current parent
 * (`parent -> newParent -> child`), keeping `newParent` anchored at `child`'s incoming edge and
 * shifting `child` plus all of its descendants rigidly outward by `newParentSize + DEPTH_GAP`.
 */
export function insertParentNodeBefore(
  nodes: readonly MindMapNode[],
  childId: string,
  initialText?: string,
  textColor?: string,
  nodeColor?: string,
): { readonly nextNodes: readonly MindMapNode[]; readonly newNodeId: string } {
  const child = nodes.find((n) => n.id === childId);
  if (!child || !child.parentId) {
    return { nextNodes: nodes, newNodeId: '' };
  }
  const parent = nodes.find((n) => n.id === child.parentId);
  if (!parent) {
    return { nextNodes: nodes, newNodeId: '' };
  }

  let dir: BranchDirection = child.direction ?? 'right';
  if (!child.direction) {
    const dx = child.x - parent.x;
    const dy = child.y - parent.y;
    dir =
      Math.abs(dx) >= Math.abs(dy)
        ? dx >= 0
          ? 'right'
          : 'left'
        : dy >= 0
          ? 'bottom'
          : 'top';
  }

  const newNodeId = `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const draftNewParent: MindMapNode = {
    id: newNodeId,
    text: initialText ?? APP_COPY.defaultChildNodeText,
    x: child.x,
    y: child.y,
    parentId: parent.id,
    direction: dir,
    fontSize: resolveChildFontSize(parent),
    textColor: textColor ?? parent.textColor,
    ...(nodeColor ? { nodeColor } : {}),
  };

  const childBounds = estimateNodeBounds(child);
  const newBounds = estimateNodeBounds(draftNewParent);
  const childHalfW = childBounds.width / 2;
  const childHalfH = childBounds.height / 2;
  const newHalfW = newBounds.width / 2;
  const newHalfH = newBounds.height / 2;

  let newParentX = child.x;
  let newParentY = child.y;
  let shiftX = 0;
  let shiftY = 0;

  if (dir === 'right') {
    newParentX = Math.round(child.x - childHalfW + newHalfW);
    shiftX = Math.round(newBounds.width + DEPTH_GAP);
  } else if (dir === 'left') {
    newParentX = Math.round(child.x + childHalfW - newHalfW);
    shiftX = -Math.round(newBounds.width + DEPTH_GAP);
  } else if (dir === 'bottom') {
    newParentY = Math.round(child.y - childHalfH + newHalfH);
    shiftY = Math.round(newBounds.height + DEPTH_GAP);
  } else {
    newParentY = Math.round(child.y + childHalfH - newHalfH);
    shiftY = -Math.round(newBounds.height + DEPTH_GAP);
  }

  const newParent: MindMapNode = {
    ...draftNewParent,
    x: newParentX,
    y: newParentY,
  };

  const shiftedSubtreeIds = collectDescendantIds(nodes, child.id);
  shiftedSubtreeIds.add(child.id);

  // Preserve visual ordering by inserting newParent right before child in the node list
  const updated: MindMapNode[] = [];
  for (const n of nodes) {
    if (n.id === child.id) {
      updated.push(newParent);
      updated.push({
        ...n,
        parentId: newNodeId,
        direction: dir,
        x: Math.round(n.x + shiftX),
        y: Math.round(n.y + shiftY),
      });
    } else if (shiftedSubtreeIds.has(n.id)) {
      updated.push({
        ...n,
        x: Math.round(n.x + shiftX),
        y: Math.round(n.y + shiftY),
      });
    } else {
      updated.push(n);
    }
  }

  // Walk up from `parent` (grandparent levels) pushing siblings ONLY if an actual 2D collision occurs
  let nextNodes: readonly MindMapNode[] = updated;
  let currentId: string | null = parent.id;
  let guard = 0;
  while (currentId && guard < 8) {
    guard += 1;
    const currNode = nextNodes.find((n) => n.id === currentId);
    if (!currNode || !currNode.parentId || !currNode.direction) break;
    nextNodes = resolveAncestorSiblingOverlap(
      nextNodes,
      currNode.parentId,
      currNode.direction,
      currNode.id,
    );
    currentId = currNode.parentId;
  }

  return {
    nextNodes,
    newNodeId,
  };
}

/**
 * Detaches a child node from its parent so it (together with its existing child subtree)
 * becomes an independent floating branch at its exact current coordinates.
 */
export function detachNodeFromParent(
  nodes: readonly MindMapNode[],
  nodeId: string,
): readonly MindMapNode[] {
  const target = nodes.find((n) => n.id === nodeId);
  if (!target || !target.parentId) return nodes;
  return nodes.map((n) => {
    if (n.id !== nodeId) return n;
    const { offsetX: _ox, offsetY: _oy, ...rest } = n;
    return {
      ...rest,
      parentId: null,
      direction: null,
      userPositioned: true,
    };
  });
}

/**
 * Re-attaches one or more top-level dragged nodes (with their entire descendant subtrees)
 * onto `targetParentId` in `direction`, preventing cycles and smoothly placing each attached
 * subtree beside `targetParentId` without overlapping existing siblings or ancestors.
 */
export function reparentNodesOntoTarget(
  nodes: readonly MindMapNode[],
  nodeIds: readonly string[],
  targetParentId: string,
  direction: BranchDirection,
): { readonly nextNodes: readonly MindMapNode[]; readonly reparentedIds: readonly string[] } {
  const targetParent = nodes.find((n) => n.id === targetParentId);
  if (!targetParent || nodeIds.length === 0) {
    return { nextNodes: nodes, reparentedIds: [] };
  }

  // Only reparent top-level roots within `nodeIds` (skip children whose ancestor is also in `nodeIds`)
  const requestedSet = new Set(nodeIds);
  const topLevelIds: string[] = [];
  for (const id of nodeIds) {
    if (id === targetParentId) continue;
    const node = nodes.find((n) => n.id === id);
    if (!node) continue;
    let cursorParent = node.parentId;
    let hasSelectedAncestor = false;
    const guardSeen = new Set<string>();
    while (cursorParent && !guardSeen.has(cursorParent)) {
      guardSeen.add(cursorParent);
      if (requestedSet.has(cursorParent)) {
        hasSelectedAncestor = true;
        break;
      }
      cursorParent = nodes.find((n) => n.id === cursorParent)?.parentId ?? null;
    }
    if (hasSelectedAncestor) continue;

    // Cycle check: never attach a node onto one of its own descendants
    const descendants = collectDescendantIds(nodes, id);
    if (descendants.has(targetParentId)) continue;

    topLevelIds.push(id);
  }

  if (topLevelIds.length === 0) {
    return { nextNodes: nodes, reparentedIds: [] };
  }

  let currentNodes: readonly MindMapNode[] = nodes;
  for (const movingId of topLevelIds) {
    const beforeNodes = currentNodes;
    const withReparented: readonly MindMapNode[] = currentNodes.map((n) => {
      if (n.id !== movingId) return n;
      const { offsetX: _ox, offsetY: _oy, ...rest } = n;
      return {
        ...rest,
        parentId: targetParentId,
        direction,
        isRoot: false,
      };
    });

    // Place the attached subtree cleanly beside `targetParentId` in `direction`
    let expanded = spreadAutoSiblingsInDirection(
      withReparented,
      beforeNodes,
      targetParentId,
      direction,
      movingId,
    );

    // Walk up ancestors pushing siblings ONLY when an actual 2D collision occurs
    let ancId: string | null = targetParentId;
    let guard = 0;
    while (ancId && guard < 8) {
      guard += 1;
      const currNode = expanded.find((n) => n.id === ancId);
      if (!currNode || !currNode.parentId || !currNode.direction) break;
      expanded = resolveAncestorSiblingOverlap(
        expanded,
        currNode.parentId,
        currNode.direction,
        currNode.id,
      );
      ancId = currNode.parentId;
    }

    currentNodes = expanded;
  }

  return {
    nextNodes: currentNodes,
    reparentedIds: topLevelIds,
  };
}

/**
 * Full 1-click rearrange: clears manual offsets across all nodes and neatly rebalances
 * every root tree on the whiteboard without overlap.
 */
export function rearrangeAllMindMapNodes(nodes: readonly MindMapNode[]): readonly MindMapNode[] {
  if (nodes.length === 0) return nodes;
  let cleared: readonly MindMapNode[] = nodes.map((n) => {
    const { userPositioned: _u, offsetX: _ox, offsetY: _oy, ...rest } = n;
    return rest;
  });

  const roots = cleared.filter((n) => n.isRoot || n.parentId === null);
  for (const root of roots) {
    cleared = rebalanceMindMapTree(cleared, root.id);
  }
  return cleared;
}

/**
 * Computes tree depth of a node (root = 0) with cycle guard.
 */
function getNodeDepth(nodeMap: ReadonlyMap<string, MindMapNode>, nodeId: string): number {
  let depth = 0;
  let curr = nodeMap.get(nodeId);
  const visited = new Set<string>();
  while (curr && curr.parentId && !visited.has(curr.id) && depth < 32) {
    visited.add(curr.id);
    curr = nodeMap.get(curr.parentId);
    depth += 1;
  }
  return depth;
}

/**
 * Rearranges ONLY the selected nodes (e.g., from marquee box-selection or Shift+click).
 * - If a single node is selected, rearranges its subtree cleanly while keeping the anchor fixed.
 * - If multiple nodes are selected, rearranges strictly the nodes inside the selection scope
 *   (moving any unselected descendants rigidly with their moved parent so branches stay intact),
 *   without disturbing any unselected siblings or branches outside the selection.
 */
export function rearrangeSelectedMindMapNodes(
  nodes: readonly MindMapNode[],
  selectedIds: readonly string[],
): readonly MindMapNode[] {
  if (nodes.length === 0 || selectedIds.length === 0) return nodes;

  const scopeSet = new Set<string>(selectedIds);
  if (selectedIds.length === 1) {
    // Selecting a single branch head and hitting Rearrange tidies its entire subtree cleanly
    const descendants = collectDescendantIds(nodes, selectedIds[0]);
    descendants.forEach((d) => scopeSet.add(d));
  }

  // Clear manual offsets ONLY on nodes inside the rearrangement scope
  let nextNodes: readonly MindMapNode[] = nodes.map((n) => {
    if (!scopeSet.has(n.id)) return n;
    const { userPositioned: _u, offsetX: _ox, offsetY: _oy, ...rest } = n;
    return rest;
  });

  const initialMap = new Map(nextNodes.map((n) => [n.id, n]));

  // Collect unique (parentId, direction) groups that contain at least one scoped child
  const groupKeys = new Map<
    string,
    { readonly parentId: string; readonly direction: BranchDirection; readonly parentDepth: number }
  >();
  for (const n of nextNodes) {
    if (!scopeSet.has(n.id)) continue;
    if (!n.parentId || !n.direction) continue;
    // If single-node subtree mode, don't move the single selected root itself — only its descendants
    if (selectedIds.length === 1 && n.id === selectedIds[0]) continue;
    const key = `${n.parentId}::${n.direction}`;
    if (!groupKeys.has(key)) {
      groupKeys.set(key, {
        parentId: n.parentId,
        direction: n.direction,
        parentDepth: getNodeDepth(initialMap, n.parentId),
      });
    }
  }

  // Process deepest parent groups first (bottom-up) so subtree spans are compact before fanning ancestors
  const orderedGroups = Array.from(groupKeys.values()).sort((a, b) => b.parentDepth - a.parentDepth);

  for (const { parentId, direction } of orderedGroups) {
    const parent = nextNodes.find((n) => n.id === parentId);
    if (!parent) continue;

    const allSameDir = nextNodes.filter(
      (n) => n.parentId === parentId && (n.direction ?? direction) === direction,
    );
    const scopedChildren = allSameDir.filter((n) => scopeSet.has(n.id));
    if (scopedChildren.length === 0) continue;

    const isHorizontal = direction === 'right' || direction === 'left';
    const parentBounds = estimateNodeBounds(parent);
    const parentHalfW = parentBounds.width / 2;
    const parentHalfH = parentBounds.height / 2;

    const orderedScoped = [...scopedChildren].sort((a, b) =>
      isHorizontal ? a.y - b.y : a.x - b.x,
    );
    const measured = orderedScoped.map((sib) => ({
      node: sib,
      bounds: estimateNodeBounds(sib),
      subtree: measureRelativeSubtreeBounds(nextNodes, sib),
    }));

    const FAN_GAP = isHorizontal ? 26 : 30;
    const spans = measured.map((m) =>
      isHorizontal
        ? Math.max(m.bounds.height, m.subtree.maxY - m.subtree.minY)
        : Math.max(m.bounds.width, m.subtree.maxX - m.subtree.minX),
    );
    const totalSpan =
      spans.reduce((sum, s) => sum + s, 0) + Math.max(0, measured.length - 1) * FAN_GAP;

    // If ALL siblings in this direction are selected, center symmetrically on parent.
    // If ONLY a subset of siblings is selected, center around the subset's own current midpoint
    // so unselected siblings remain untouched in their own space!
    const allSelectedInDir = scopedChildren.length === allSameDir.length;
    const subsetCenter = allSelectedInDir
      ? isHorizontal
        ? parent.y
        : parent.x
      : orderedScoped.reduce((sum, n) => sum + (isHorizontal ? n.y : n.x), 0) / orderedScoped.length;

    let cursor = subsetCenter - totalSpan / 2;
    const targets = new Map<string, { x: number; y: number }>();

    for (let i = 0; i < measured.length; i += 1) {
      const item = measured[i];
      const halfW = item.bounds.width / 2;
      const halfH = item.bounds.height / 2;
      let targetX: number;
      let targetY: number;

      if (direction === 'right') {
        const leftExtent = Math.max(halfW, -item.subtree.minX);
        targetX = Math.round(parent.x + parentHalfW + DEPTH_GAP + leftExtent);
        targetY = Math.round(cursor - item.subtree.minY);
      } else if (direction === 'left') {
        const rightExtent = Math.max(halfW, item.subtree.maxX);
        targetX = Math.round(parent.x - parentHalfW - DEPTH_GAP - rightExtent);
        targetY = Math.round(cursor - item.subtree.minY);
      } else if (direction === 'bottom') {
        const topExtent = Math.max(halfH, -item.subtree.minY);
        targetX = Math.round(cursor - item.subtree.minX);
        targetY = Math.round(parent.y + parentHalfH + DEPTH_GAP + topExtent);
      } else {
        const bottomExtent = Math.max(halfH, item.subtree.maxY);
        targetX = Math.round(cursor - item.subtree.minX);
        targetY = Math.round(parent.y - parentHalfH - DEPTH_GAP - bottomExtent);
      }

      targets.set(item.node.id, { x: targetX, y: targetY });
      cursor += spans[i] + FAN_GAP;
    }

    // Apply rigid deltas to each scoped child and its descendants
    const deltaById = new Map<string, { readonly dx: number; readonly dy: number }>();
    for (const item of measured) {
      const target = targets.get(item.node.id);
      if (!target) continue;
      const dx = target.x - item.node.x;
      const dy = target.y - item.node.y;
      if (dx === 0 && dy === 0) continue;
      deltaById.set(item.node.id, { dx, dy });
      item.subtree.descendantIds.forEach((descId) => {
        deltaById.set(descId, { dx, dy });
      });
    }

    if (deltaById.size > 0) {
      nextNodes = nextNodes.map((n) => {
        const delta = deltaById.get(n.id);
        if (!delta) return n;
        return {
          ...n,
          x: Math.round(n.x + delta.dx),
          y: Math.round(n.y + delta.dy),
        };
      });
    }
  }

  return nextNodes;
}

/**
 * Deletes one or more nodes and their descendant subtrees and cleans attached relations,
 * preserving all remaining nodes' exact positions while keeping at least one core root node.
 */
export function deleteNodesAndSubtrees(
  mindMap: SubjectMindMap,
  nodeIds: readonly string[],
): SubjectMindMap {
  if (nodeIds.length === 0) return mindMap;

  const allRoots = mindMap.nodes.filter((n) => n.isRoot || n.parentId === null);
  const protectedRootId = allRoots[0]?.id ?? mindMap.nodes[0]?.id ?? null;

  // Allow deleting extra roots as long as at least one root remains on the whiteboard
  const candidateIds = new Set(nodeIds);
  const rootsRemaining = allRoots.filter((r) => !candidateIds.has(r.id));
  if (rootsRemaining.length === 0 && protectedRootId) {
    candidateIds.delete(protectedRootId);
  }

  if (candidateIds.size === 0) return mindMap;

  const toRemove = new Set<string>();

  for (const id of candidateIds) {
    const target = mindMap.nodes.find((n) => n.id === id);
    if (!target) continue;
    toRemove.add(id);
    const descendants = collectDescendantIds(mindMap.nodes, id);
    descendants.forEach((d) => toRemove.add(d));
  }

  if (toRemove.size === 0) return mindMap;

  const remainingNodes: readonly MindMapNode[] = mindMap.nodes.filter((n) => !toRemove.has(n.id));

  return {
    ...mindMap,
    nodes: remainingNodes,
    relations: mindMap.relations.filter(
      (r) => !toRemove.has(r.sourceId) && !toRemove.has(r.targetId),
    ),
  };
}

/**
 * Deletes a single node and its entire descendant subtree, removes any attached relations,
 * and rebalances remaining branches cleanly.
 */
export function deleteNodeAndSubtree(
  mindMap: SubjectMindMap,
  nodeId: string,
): SubjectMindMap {
  return deleteNodesAndSubtrees(mindMap, [nodeId]);
}

/**
 * Computes a calligraphic tapered-feeling cubic Bezier path and exact visible-gap midpoint
 * between parent and child so inline branch notes sit cleanly centered between the two cards.
 */
export function getBranchBezierGeometry(
  parent: MindMapNode,
  child: MindMapNode,
): {
  readonly path: string;
  readonly midX: number;
  readonly midY: number;
  readonly labelX: number;
  readonly labelY: number;
  readonly labelOffsetX: number;
  readonly labelOffsetY: number;
} {
  const dx = child.x - parent.x;
  const dy = child.y - parent.y;
  const isVertical = child.direction === 'top' || child.direction === 'bottom';

  let cp1x: number;
  let cp1y: number;
  let cp2x: number;
  let cp2y: number;

  if (isVertical) {
    cp1x = parent.x;
    cp1y = parent.y + dy * 0.52;
    cp2x = child.x;
    cp2y = child.y - dy * 0.45;
  } else {
    cp1x = parent.x + dx * 0.48;
    cp1y = parent.y;
    cp2x = child.x - dx * 0.44;
    cp2y = child.y;
  }

  const path = `M ${parent.x} ${parent.y} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${child.x} ${child.y}`;

  // Pick t in [0.22, 0.78] so the midpoint sits dead-center in the open visual gap
  // between parent and child cards even when one card is much wider/taller than the other.
  const parentBounds = estimateNodeBounds(parent);
  const childBounds = estimateNodeBounds(child);
  let t = 0.5;
  if (!isVertical && Math.abs(dx) > 12) {
    const sign = dx >= 0 ? 1 : -1;
    const visStart = parent.x + sign * (parentBounds.width / 2);
    const visEnd = child.x - sign * (childBounds.width / 2);
    const targetX = (visStart + visEnd) / 2;
    t = Math.max(0.22, Math.min(0.78, (targetX - parent.x) / dx));
  } else if (isVertical && Math.abs(dy) > 12) {
    const sign = dy >= 0 ? 1 : -1;
    const visStart = parent.y + sign * (parentBounds.height / 2);
    const visEnd = child.y - sign * (childBounds.height / 2);
    const targetY = (visStart + visEnd) / 2;
    t = Math.max(0.22, Math.min(0.78, (targetY - parent.y) / dy));
  }

  const mt = 1 - t;
  const midX = Number(
    (
      mt * mt * mt * parent.x +
      3 * mt * mt * t * cp1x +
      3 * mt * t * t * cp2x +
      t * t * t * child.x
    ).toFixed(1),
  );
  const midY = Number(
    (
      mt * mt * mt * parent.y +
      3 * mt * mt * t * cp1y +
      3 * mt * t * t * cp2y +
      t * t * t * child.y
    ).toFixed(1),
  );

  const labelOffsetX = typeof child.branchLabelOffsetX === 'number' ? child.branchLabelOffsetX : 0;
  const labelOffsetY = typeof child.branchLabelOffsetY === 'number' ? child.branchLabelOffsetY : 0;

  return {
    path,
    midX,
    midY,
    labelX: Number((midX + labelOffsetX).toFixed(1)),
    labelY: Number((midY + labelOffsetY).toFixed(1)),
    labelOffsetX,
    labelOffsetY,
  };
}

export function getBranchBezierPath(parent: MindMapNode, child: MindMapNode): string {
  return getBranchBezierGeometry(parent, child).path;
}

export interface RelationEndpoint {
  readonly x: number;
  readonly y: number;
  readonly halfW?: number;
  readonly halfH?: number;
  readonly clipToBorder?: boolean;
}

function projectPointToRectBorder(
  endpoint: RelationEndpoint,
  towardX: number,
  towardY: number,
  margin = 6,
): { readonly x: number; readonly y: number } {
  if (!endpoint.clipToBorder || !endpoint.halfW || !endpoint.halfH) {
    return { x: endpoint.x, y: endpoint.y };
  }
  const dx = towardX - endpoint.x;
  const dy = towardY - endpoint.y;
  if (Math.hypot(dx, dy) < 1) {
    return { x: endpoint.x, y: endpoint.y };
  }
  const rx = endpoint.halfW + margin;
  const ry = endpoint.halfH + margin;
  const scaleX = Math.abs(dx) > 1e-4 ? rx / Math.abs(dx) : Infinity;
  const scaleY = Math.abs(dy) > 1e-4 ? ry / Math.abs(dy) : Infinity;
  const t = Math.min(scaleX, scaleY, 1);
  return {
    x: Number((endpoint.x + dx * t).toFixed(1)),
    y: Number((endpoint.y + dy * t).toFixed(1)),
  };
}

/**
 * Computes quadratic Bezier path and label anchor positioned cleanly relative to
 * nodes or mounted canvas images (border-anchored for images so arrows land on the frame edge).
 */
export function getRelationCurveGeometry(
  source: RelationEndpoint,
  target: RelationEndpoint,
  curveOffset: number,
  customOffsets?: {
    readonly controlOffsetX?: number;
    readonly controlOffsetY?: number;
    readonly labelOffsetX?: number;
    readonly labelOffsetY?: number;
  },
): {
  readonly path: string;
  readonly startX: number;
  readonly startY: number;
  readonly endX: number;
  readonly endY: number;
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

  const startPt = projectPointToRectBorder(source, cx, cy, 6);
  const endPt = projectPointToRectBorder(target, cx, cy, 6);

  // Exact point on quadratic Bezier at t = 0.5 using rendered endpoints
  const midX = 0.25 * startPt.x + 0.5 * cx + 0.25 * endPt.x;
  const midY = 0.25 * startPt.y + 0.5 * cy + 0.25 * endPt.y;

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
    path: `M ${startPt.x} ${startPt.y} Q ${cx} ${cy} ${endPt.x} ${endPt.y}`,
    startX: startPt.x,
    startY: startPt.y,
    endX: endPt.x,
    endY: endPt.y,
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

  nodes = rebalanceMindMapTree(nodes, rootId);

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

interface WorldRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

function computeMindMapWorldBounds(map: SubjectMindMap): WorldRect | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const node of map.nodes) {
    const { width, height } = estimateNodeBounds(node);
    const halfW = width * 0.5;
    const halfH = height * 0.5;
    if (node.x - halfW < minX) minX = node.x - halfW;
    if (node.x + halfW > maxX) maxX = node.x + halfW;
    if (node.y - halfH < minY) minY = node.y - halfH;
    if (node.y + halfH > maxY) maxY = node.y + halfH;
  }

  for (const img of map.images ?? []) {
    const halfW = Math.max(40, img.width || 200) * 0.5;
    const halfH = Math.max(40, img.height || 140) * 0.5;
    if (img.x - halfW < minX) minX = img.x - halfW;
    if (img.x + halfW > maxX) maxX = img.x + halfW;
    if (img.y - halfH < minY) minY = img.y - halfH;
    if (img.y + halfH > maxY) maxY = img.y + halfH;
  }

  for (const stroke of map.strokes ?? []) {
    for (const pt of stroke.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
  }

  for (const note of map.notes ?? []) {
    const halfW = Math.max(120, note.width || 440) * 0.5;
    const halfH = Math.max(100, note.height || 520) * 0.5;
    if (note.x - halfW < minX) minX = note.x - halfW;
    if (note.x + halfW > maxX) maxX = note.x + halfW;
    if (note.y - halfH < minY) minY = note.y - halfH;
    if (note.y + halfH > maxY) maxY = note.y + halfH;
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  return { minX, maxX, minY, maxY };
}

/**
 * Appends an imported mind map (PDF / JSON / HTML) onto the current whiteboard as an
 * independent tree in clear canvas space, preserving every existing node, relation, image,
 * handwritten stroke, and notebook sheet. Only replaces the untouched default blank placeholder canvas.
 */
export function appendImportedMindMap(
  existing: SubjectMindMap,
  generated: SubjectMindMap,
): {
  readonly nextMindMap: SubjectMindMap;
  readonly importedRootIds: readonly string[];
  readonly focusCenter: { readonly x: number; readonly y: number };
  readonly replacedEmptyCanvas: boolean;
} {
  const existingNodes = existing.nodes ?? [];
  const existingRelations = existing.relations ?? [];
  const existingImages = existing.images ?? [];
  const existingStrokes = existing.strokes ?? [];
  const existingNotes = existing.notes ?? [];

  const isPristineBlank =
    existingRelations.length === 0 &&
    existingImages.length === 0 &&
    existingStrokes.length === 0 &&
    existingNotes.length === 0 &&
    (existingNodes.length === 0 ||
      (existingNodes.length === 1 &&
        !existingNodes[0].parentId &&
        (existingNodes[0].text.trim() === '' ||
          existingNodes[0].text.trim() === APP_COPY.defaultRootNodeText)));

  const batchPrefix = `imp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const nodeIdMap = new Map<string, string>();
  const imageIdMap = new Map<string, string>();

  generated.nodes.forEach((node, idx) => {
    nodeIdMap.set(node.id, `${batchPrefix}-n${idx}`);
  });
  (generated.images ?? []).forEach((img, idx) => {
    imageIdMap.set(img.id, `${batchPrefix}-img${idx}`);
  });

  const entityIdMap = new Map<string, string>([...nodeIdMap, ...imageIdMap]);

  const existingBounds = isPristineBlank ? null : computeMindMapWorldBounds(existing);
  const importBounds = computeMindMapWorldBounds(generated);

  let dx = 0;
  let dy = 0;
  if (existingBounds && importBounds) {
    const existingCenterX = (existingBounds.minX + existingBounds.maxX) * 0.5;
    const importCenterX = (importBounds.minX + importBounds.maxX) * 0.5;
    dx = Math.round(existingCenterX - importCenterX);
    dy = Math.round(existingBounds.maxY + 160 - importBounds.minY);
  }

  const remappedNodes: MindMapNode[] = generated.nodes.map((node) => {
    const mappedId = nodeIdMap.get(node.id) ?? `${batchPrefix}-${node.id}`;
    const mappedParentId =
      node.parentId && nodeIdMap.has(node.parentId) ? nodeIdMap.get(node.parentId)! : null;
    return {
      ...node,
      id: mappedId,
      parentId: mappedParentId,
      isRoot: mappedParentId === null ? true : node.isRoot,
      x: Math.round(node.x + dx),
      y: Math.round(node.y + dy),
    };
  });

  const remappedImages = (generated.images ?? []).map((img) => ({
    ...img,
    id: imageIdMap.get(img.id) ?? `${batchPrefix}-${img.id}`,
    x: Math.round(img.x + dx),
    y: Math.round(img.y + dy),
  }));

  const remappedRelations: MindMapRelation[] = (generated.relations ?? [])
    .map((rel, idx) => {
      const nextSource = entityIdMap.get(rel.sourceId);
      const nextTarget = entityIdMap.get(rel.targetId);
      if (!nextSource || !nextTarget) return null;
      return {
        ...rel,
        id: `${batchPrefix}-r${idx}`,
        sourceId: nextSource,
        targetId: nextTarget,
      };
    })
    .filter((rel): rel is MindMapRelation => rel !== null);

  const remappedStrokes = (generated.strokes ?? []).map((stroke, idx) => ({
    ...stroke,
    id: `${batchPrefix}-s${idx}`,
    attachedNodeId: stroke.attachedNodeId ? nodeIdMap.get(stroke.attachedNodeId) : undefined,
    points: stroke.points.map((pt) => ({
      ...pt,
      x: Number((pt.x + dx).toFixed(2)),
      y: Number((pt.y + dy).toFixed(2)),
    })),
  }));

  const remappedNotes = (generated.notes ?? []).map((note, idx) => ({
    ...note,
    id: `${batchPrefix}-nb${idx}`,
    x: Math.round(note.x + dx),
    y: Math.round(note.y + dy),
  }));

  const importedRoots = remappedNodes.filter((n) => n.parentId === null);
  const importedRootIds = importedRoots.map((n) => n.id);
  const primaryRoot = importedRoots[0];
  const isRightwardTree =
    Boolean(primaryRoot) &&
    remappedNodes.length >= 4 &&
    remappedNodes.every((n) => n.parentId === null || n.direction === 'right');

  const focusCenter = isRightwardTree && primaryRoot
    ? {
        x: Math.round(primaryRoot.x + 260),
        y: Math.round(primaryRoot.y),
      }
    : importBounds
      ? {
          x: Math.round((importBounds.minX + importBounds.maxX) * 0.5 + dx),
          y: Math.round((importBounds.minY + importBounds.maxY) * 0.5 + dy),
        }
      : { x: 0, y: 0 };

  const mergedNotes = isPristineBlank ? remappedNotes : [...existingNotes, ...remappedNotes];
  const nextMindMap: SubjectMindMap = isPristineBlank
    ? {
        nodes: remappedNodes,
        relations: remappedRelations,
        images: remappedImages,
        strokes: remappedStrokes,
        ...(mergedNotes.length > 0 ? { notes: mergedNotes } : {}),
      }
    : {
        nodes: [...existingNodes, ...remappedNodes],
        relations: [...existingRelations, ...remappedRelations],
        images: [...existingImages, ...remappedImages],
        strokes: [...existingStrokes, ...remappedStrokes],
        ...(mergedNotes.length > 0 ? { notes: mergedNotes } : {}),
      };

  return {
    nextMindMap,
    importedRootIds,
    focusCenter,
    replacedEmptyCanvas: isPristineBlank,
  };
}
