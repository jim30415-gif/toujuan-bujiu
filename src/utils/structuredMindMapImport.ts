import type {
  BranchDirection,
  MindMapNode,
  MindMapRelation,
  SubjectMindMap,
} from '../types';
import {
  addBalancedBranchNode,
  estimateNodeBounds,
  layoutOutlineToMindMap,
} from '../hooks/useMindMapLayout';
import { normalizeHexColor } from './colorUtils';

function safeHex(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return normalizeHexColor(value) ?? undefined;
}

const MAX_IMPORTED_NODES = 600;
const MAX_TREE_DEPTH = 10;
const FOUR_DIRECTIONS: readonly BranchDirection[] = ['right', 'left', 'bottom', 'top'];
const RELATION_COLORS = ['#B33A2B', '#346273', '#3B6B52', '#8C5332'];

interface TreeDraftNode {
  readonly text: string;
  readonly children: TreeDraftNode[];
  readonly nodeColor?: string;
  readonly textColor?: string;
  readonly fontSize?: number;
  readonly width?: number;
  readonly sourceId?: string;
}

interface RawRelationHint {
  readonly sourceRef: string | number;
  readonly targetRef: string | number;
  readonly label: string;
  readonly color?: string;
}

export interface StructuredImportResult {
  readonly mindMap: SubjectMindMap;
  readonly notice: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stripExtension(filename: string): string {
  return filename.replace(/\.(json|html?|xhtml|pdf)$/i, '').trim() || '匯入心智圖';
}

function cleanLabel(raw: unknown, maxLen = 500): string {
  if (typeof raw !== 'string') return '';
  const collapsed = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
  if (!collapsed) return '';
  return collapsed.length > maxLen ? `${collapsed.slice(0, maxLen - 1)}…` : collapsed;
}

function extractNodeText(obj: Record<string, unknown>): string {
  const keys = ['text', 'title', 'topic', 'name', 'label', 'heading', 'content', 'summary', 'value'];
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      return cleanLabel(val, 500);
    }
  }
  return '';
}

function extractChildrenArray(obj: Record<string, unknown>): unknown[] {
  const keys = ['children', 'branches', 'subtopics', 'nodes', 'sections', 'items', 'points', 'list'];
  for (const key of keys) {
    const val = obj[key];
    if (Array.isArray(val) && val.length > 0) {
      return val;
    }
  }
  return [];
}

function parseRawRelations(rawList: unknown): readonly RawRelationHint[] {
  if (!Array.isArray(rawList)) return [];
  const results: RawRelationHint[] = [];
  for (const item of rawList) {
    if (!isRecord(item)) continue;
    const sourceRef =
      (item.sourceId as string | number | undefined) ??
      (item.from as string | number | undefined) ??
      (item.source as string | number | undefined) ??
      (item.fromIndex as number | undefined);
    const targetRef =
      (item.targetId as string | number | undefined) ??
      (item.to as string | number | undefined) ??
      (item.target as string | number | undefined) ??
      (item.toIndex as number | undefined);
    if (sourceRef === undefined || targetRef === undefined) continue;
    const label = cleanLabel(item.label ?? item.text ?? item.title ?? '', 64);
    const color = safeHex(item.color);
    results.push({ sourceRef, targetRef, label, color });
  }
  return results;
}

function countTreeStats(node: TreeDraftNode, depth = 0): { readonly count: number; readonly maxDepth: number } {
  let count = 1;
  let maxDepth = depth;
  for (const child of node.children) {
    const sub = countTreeStats(child, depth + 1);
    count += sub.count;
    if (sub.maxDepth > maxDepth) maxDepth = sub.maxDepth;
  }
  return { count, maxDepth };
}

function suggestCardWidth(text: string, depth: number, explicitWidth?: number): number | undefined {
  if (typeof explicitWidth === 'number' && Number.isFinite(explicitWidth) && explicitWidth >= 120) {
    return Math.round(explicitWidth);
  }
  const charLen = Array.from(text).length;
  if (depth === 0) {
    return charLen > 24 || text.includes('\n') ? 280 : undefined;
  }
  if (charLen > 52) return 380;
  if (charLen > 28) return 310;
  return undefined;
}

function suggestFontSize(depth: number, explicitSize?: number): number {
  if (typeof explicitSize === 'number' && Number.isFinite(explicitSize) && explicitSize >= 12) {
    return Math.min(34, Math.round(explicitSize));
  }
  if (depth === 0) return 22;
  if (depth === 1) return 18;
  if (depth === 2) return 16;
  return 15;
}

/**
 * O(N) tidy left-to-right horizontal tree layout with mathematically zero node overlap.
 * Mirrors standard horizontal mind-map exports (HTML / XMind / MindElixir / Markmap) where
 * every parent is cleanly vertically centered against its child subtrees.
 */
function layoutHorizontalTreeToMindMap(
  rootTree: TreeDraftNode,
  relationHints: readonly RawRelationHint[] = [],
): SubjectMindMap {
  const stamp = Date.now();
  let seq = 0;

  interface MeasuredNode {
    readonly id: string;
    readonly parentId: string | null;
    readonly depth: number;
    readonly draft: TreeDraftNode;
    readonly fontSize: number;
    readonly width?: number;
    readonly estW: number;
    readonly estH: number;
    readonly children: MeasuredNode[];
    subtreeH: number;
    childrenTotalH: number;
  }

  const sourceIdToNodeId = new Map<string, string>();
  const textToNodeId = new Map<string, string>();
  const topBranchIds: string[] = [];

  const siblingGapForDepth = (depth: number): number => {
    if (depth === 0) return 34;
    if (depth === 1) return 22;
    return 14;
  };

  const colGapForDepth = (depth: number): number => {
    if (depth === 0) return 96;
    if (depth === 1) return 80;
    return 68;
  };

  const buildMeasured = (
    draft: TreeDraftNode,
    parentId: string | null,
    depth: number,
  ): MeasuredNode | null => {
    if (depth > MAX_TREE_DEPTH || seq >= MAX_IMPORTED_NODES) return null;
    const id = depth === 0 ? `node-imp-root-${stamp}` : `node-imp-${stamp}-${seq}`;
    seq += 1;

    const fontSize = suggestFontSize(depth, draft.fontSize);
    const width = suggestCardWidth(draft.text || '節點', depth, draft.width);
    const probeNode: MindMapNode = {
      id,
      text: draft.text || (depth === 0 ? '匯入心智圖' : '節點'),
      x: 0,
      y: 0,
      parentId,
      direction: depth === 0 ? null : 'right',
      fontSize,
      textColor: safeHex(draft.textColor) ?? '#1E1D1B',
      nodeColor: safeHex(draft.nodeColor),
      isRoot: depth === 0,
      width,
    };
    const bounds = estimateNodeBounds(probeNode);

    if (depth === 1) topBranchIds.push(id);
    if (draft.sourceId) sourceIdToNodeId.set(draft.sourceId, id);
    if (draft.text && !textToNodeId.has(draft.text)) {
      textToNodeId.set(draft.text, id);
    }

    const measuredChildren: MeasuredNode[] = [];
    for (const child of draft.children) {
      const m = buildMeasured(child, id, depth + 1);
      if (m) measuredChildren.push(m);
    }

    const gap = siblingGapForDepth(depth);
    const childrenTotalH =
      measuredChildren.length > 0
        ? measuredChildren.reduce((sum, c) => sum + c.subtreeH, 0) +
          gap * (measuredChildren.length - 1)
        : 0;
    const subtreeH = Math.max(bounds.height, childrenTotalH);

    return {
      id,
      parentId,
      depth,
      draft,
      fontSize,
      width,
      estW: bounds.width,
      estH: bounds.height,
      children: measuredChildren,
      subtreeH,
      childrenTotalH,
    };
  };

  const measuredRoot = buildMeasured(rootTree, null, 0);
  if (!measuredRoot) {
    return { nodes: [], relations: [], strokes: [], images: [] };
  }

  const nodes: MindMapNode[] = [];
  const placeNode = (m: MeasuredNode, leftX: number, centerY: number) => {
    const cx = Math.round(leftX + m.estW * 0.5);
    const cy = Math.round(centerY);
    nodes.push({
      id: m.id,
      text: m.draft.text || (m.depth === 0 ? '匯入心智圖' : '節點'),
      x: cx,
      y: cy,
      parentId: m.parentId,
      direction: m.depth === 0 ? null : 'right',
      fontSize: m.fontSize,
      textColor: safeHex(m.draft.textColor) ?? '#1E1D1B',
      nodeColor: safeHex(m.draft.nodeColor),
      isRoot: m.depth === 0,
      width: m.width,
      userPositioned: true,
    });

    if (m.children.length === 0) return;
    const nextLeftX = leftX + m.estW + colGapForDepth(m.depth);
    const gap = siblingGapForDepth(m.depth);
    let cursorY = centerY - m.childrenTotalH * 0.5;
    for (const child of m.children) {
      const childCenterY = cursorY + child.subtreeH * 0.5;
      placeNode(child, nextLeftX, childCenterY);
      cursorY += child.subtreeH + gap;
    }
  };

  placeNode(measuredRoot, -measuredRoot.estW * 0.5, 0);

  const relations: MindMapRelation[] = [];
  relationHints.forEach((hint, idx) => {
    const resolveRef = (ref: string | number): string | undefined => {
      if (typeof ref === 'number') return topBranchIds[ref];
      return sourceIdToNodeId.get(ref) ?? textToNodeId.get(ref);
    };
    const sourceId = resolveRef(hint.sourceRef);
    const targetId = resolveRef(hint.targetRef);
    if (!sourceId || !targetId || sourceId === targetId) return;
    relations.push({
      id: `rel-imp-${stamp}-${idx}`,
      sourceId,
      targetId,
      label: hint.label,
      curveOffset: idx % 2 === 0 ? -64 : 64,
      color: hint.color ?? RELATION_COLORS[idx % RELATION_COLORS.length],
    });
  });

  return {
    nodes,
    relations,
    strokes: [],
    images: [],
  };
}

/**
 * Lays out an arbitrary-depth TreeDraftNode into a clean SubjectMindMap with zero node overlap.
 * Deep or structured multi-branch trees use tidy horizontal left-to-right layout so long notes
 * and deep hierarchies stay crisp and readable; small radial outlines use 4-directional fan-out.
 */
function layoutTreeToMindMap(
  rootTree: TreeDraftNode,
  relationHints: readonly RawRelationHint[] = [],
  forceHorizontal = false,
): SubjectMindMap {
  const stats = countTreeStats(rootTree);
  if (forceHorizontal || stats.maxDepth >= 3 || stats.count >= 12) {
    return layoutHorizontalTreeToMindMap(rootTree, relationHints);
  }

  const stamp = Date.now();
  const rootId = `node-imp-root-${stamp}`;
  let nodes: readonly MindMapNode[] = [
    {
      id: rootId,
      text: rootTree.text || '匯入心智圖',
      x: 0,
      y: 0,
      parentId: null,
      direction: null,
      fontSize: rootTree.fontSize && rootTree.fontSize >= 14 ? Math.min(34, rootTree.fontSize) : 24,
      textColor: safeHex(rootTree.textColor) ?? '#1E1D1B',
      nodeColor: safeHex(rootTree.nodeColor),
      isRoot: true,
    },
  ];

  const sourceIdToNodeId = new Map<string, string>();
  const textToNodeId = new Map<string, string>();
  if (rootTree.sourceId) sourceIdToNodeId.set(rootTree.sourceId, rootId);
  if (rootTree.text) textToNodeId.set(rootTree.text, rootId);

  const topBranchIds: string[] = [];

  const appendChildren = (
    parentId: string,
    children: readonly TreeDraftNode[],
    inheritedDir: BranchDirection | null,
    depth: number,
  ) => {
    if (depth > MAX_TREE_DEPTH || nodes.length >= MAX_IMPORTED_NODES) return;

    children.forEach((child, idx) => {
      if (nodes.length >= MAX_IMPORTED_NODES) return;
      const dir: BranchDirection =
        inheritedDir ?? FOUR_DIRECTIONS[idx % FOUR_DIRECTIONS.length];
      const added = addBalancedBranchNode(
        nodes,
        parentId,
        dir,
        child.text || '節點',
        safeHex(child.textColor) ?? '#1E1D1B',
        safeHex(child.nodeColor),
        true,
      );
      if (!added.newNodeId) return;
      nodes = added.nextNodes;

      if (depth === 1) topBranchIds.push(added.newNodeId);
      if (child.sourceId) sourceIdToNodeId.set(child.sourceId, added.newNodeId);
      if (child.text && !textToNodeId.has(child.text)) {
        textToNodeId.set(child.text, added.newNodeId);
      }

      if (child.children.length > 0) {
        appendChildren(added.newNodeId, child.children, dir, depth + 1);
      }
    });
  };

  appendChildren(rootId, rootTree.children, null, 1);

  const relations: MindMapRelation[] = [];
  relationHints.forEach((hint, idx) => {
    const resolveRef = (ref: string | number): string | undefined => {
      if (typeof ref === 'number') return topBranchIds[ref];
      return sourceIdToNodeId.get(ref) ?? textToNodeId.get(ref);
    };
    const sourceId = resolveRef(hint.sourceRef);
    const targetId = resolveRef(hint.targetRef);
    if (!sourceId || !targetId || sourceId === targetId) return;
    relations.push({
      id: `rel-imp-${stamp}-${idx}`,
      sourceId,
      targetId,
      label: hint.label,
      curveOffset: idx % 2 === 0 ? -64 : 64,
      color: hint.color ?? RELATION_COLORS[idx % RELATION_COLORS.length],
    });
  });

  return {
    nodes,
    relations,
    strokes: [],
    images: [],
  };
}

/**
 * Attempts to interpret a parsed JSON object as a native Nodes SubjectMindMap
 * (preserving exact x/y coordinates, styling, relations, strokes, images if present).
 */
function tryParseNativeNodesMap(candidate: unknown): SubjectMindMap | null {
  if (!isRecord(candidate)) return null;
  const rawNodes = candidate.nodes;
  if (!Array.isArray(rawNodes) || rawNodes.length === 0) return null;

  const validRecords = rawNodes.filter(isRecord);
  if (validRecords.length === 0) return null;

  // Check if nodes carry explicit numeric x/y coordinates
  const hasCoordinates = validRecords.every(
    (n) => typeof n.x === 'number' && Number.isFinite(n.x) && typeof n.y === 'number' && Number.isFinite(n.y),
  );

  if (!hasCoordinates) return null;

  const stamp = Date.now();
  const idMap = new Map<string, string>();
  validRecords.slice(0, MAX_IMPORTED_NODES).forEach((raw, idx) => {
    const origId = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `orig-${idx}`;
    idMap.set(origId, `node-json-${stamp}-${idx}`);
  });

  const nodes: MindMapNode[] = validRecords.slice(0, MAX_IMPORTED_NODES).map((raw, idx) => {
    const origId = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `orig-${idx}`;
    const origParent = typeof raw.parentId === 'string' ? raw.parentId.trim() : null;
    const mappedParent = origParent ? idMap.get(origParent) ?? null : null;
    const rawDir = raw.direction;
    const direction: BranchDirection | null =
      rawDir === 'top' || rawDir === 'right' || rawDir === 'bottom' || rawDir === 'left'
        ? rawDir
        : null;
    const text = extractNodeText(raw) || '節點';
    return {
      id: idMap.get(origId)!,
      text,
      x: Number(raw.x),
      y: Number(raw.y),
      parentId: mappedParent,
      direction,
      fontSize:
        typeof raw.fontSize === 'number' && Number.isFinite(raw.fontSize)
          ? Math.max(12, Math.min(48, raw.fontSize))
          : mappedParent === null
            ? 24
            : 16,
      textColor: safeHex(raw.textColor) ?? '#1E1D1B',
      nodeColor: safeHex(raw.nodeColor),
      isRoot: Boolean(raw.isRoot) || mappedParent === null,
      width:
        typeof raw.width === 'number' && Number.isFinite(raw.width) && raw.width > 40
          ? raw.width
          : undefined,
      height:
        typeof raw.height === 'number' && Number.isFinite(raw.height) && raw.height > 28
          ? raw.height
          : undefined,
      userPositioned: typeof raw.userPositioned === 'boolean' ? raw.userPositioned : true,
    };
  });

  const relations: MindMapRelation[] = [];
  if (Array.isArray(candidate.relations)) {
    candidate.relations.forEach((raw, idx) => {
      if (!isRecord(raw)) return;
      const src = typeof raw.sourceId === 'string' ? idMap.get(raw.sourceId) : undefined;
      const dst = typeof raw.targetId === 'string' ? idMap.get(raw.targetId) : undefined;
      if (!src || !dst || src === dst) return;
      relations.push({
        id: `rel-json-${stamp}-${idx}`,
        sourceId: src,
        targetId: dst,
        label: cleanLabel(raw.label ?? '', 64),
        curveOffset:
          typeof raw.curveOffset === 'number' && Number.isFinite(raw.curveOffset)
            ? raw.curveOffset
            : -60,
        color: safeHex(raw.color) ?? '#B33A2B',
      });
    });
  }

  const strokes: SubjectMindMap['strokes'][number][] = Array.isArray(candidate.strokes)
    ? (candidate.strokes as SubjectMindMap['strokes'][number][]).filter(
        (s) => isRecord(s) && Array.isArray(s.points) && s.points.length >= 2,
      )
    : [];

  const images: SubjectMindMap['images'][number][] = Array.isArray(candidate.images)
    ? (candidate.images as SubjectMindMap['images'][number][]).filter(
        (img) => isRecord(img) && typeof img.src === 'string' && typeof img.x === 'number',
      )
    : [];

  return { nodes, relations, strokes, images };
}

/**
 * Converts a flat list of `{ id, parentId, text }` objects (without coordinates) into a tree.
 */
function tryParseFlatIdParentNodes(candidate: unknown, fallbackTitle: string): TreeDraftNode | null {
  if (!isRecord(candidate) || !Array.isArray(candidate.nodes)) return null;
  const records = candidate.nodes.filter(isRecord);
  if (records.length === 0) return null;
  const hasIds = records.some((r) => typeof r.id === 'string' || typeof r.id === 'number');
  if (!hasIds) return null;

  const byId = new Map<string, TreeDraftNode>();
  const parentOf = new Map<string, string | null>();
  const order: string[] = [];

  records.forEach((rec, idx) => {
    const id = String(rec.id ?? `flat-${idx}`);
    const parentId =
      rec.parentId !== undefined && rec.parentId !== null && String(rec.parentId).trim() !== ''
        ? String(rec.parentId)
        : rec.parent !== undefined && rec.parent !== null && String(rec.parent).trim() !== ''
          ? String(rec.parent)
          : null;
    byId.set(id, {
      text: extractNodeText(rec) || `節點 ${idx + 1}`,
      children: [],
      nodeColor: typeof rec.nodeColor === 'string' ? rec.nodeColor : typeof rec.color === 'string' ? rec.color : undefined,
      textColor: typeof rec.textColor === 'string' ? rec.textColor : undefined,
      fontSize: typeof rec.fontSize === 'number' ? rec.fontSize : undefined,
      sourceId: id,
    });
    parentOf.set(id, parentId);
    order.push(id);
  });

  const roots: TreeDraftNode[] = [];
  order.forEach((id) => {
    const node = byId.get(id)!;
    const pid = parentOf.get(id);
    if (pid && byId.has(pid) && pid !== id) {
      byId.get(pid)!.children.push(node);
    } else {
      roots.push(node);
    }
  });

  if (roots.length === 1) return roots[0];
  if (roots.length > 1) {
    return {
      text: extractNodeText(candidate) || fallbackTitle,
      children: roots,
    };
  }
  return null;
}

/**
 * Recursively converts arbitrary nested JSON mind-map nodes into a TreeDraftNode.
 */
function convertAnyJsonToTree(value: unknown, fallbackLabel: string, depth = 0): TreeDraftNode | null {
  if (depth > MAX_TREE_DEPTH + 1) return null;
  if (typeof value === 'string') {
    const text = cleanLabel(value, 500);
    return text ? { text, children: [] } : null;
  }
  if (Array.isArray(value)) {
    const children = value
      .map((item, idx) => convertAnyJsonToTree(item, `分支 ${idx + 1}`, depth + 1))
      .filter((n): n is TreeDraftNode => Boolean(n));
    if (children.length === 0) return null;
    return { text: fallbackLabel, children };
  }
  if (!isRecord(value)) return null;

  const text = extractNodeText(value) || fallbackLabel;
  const rawChildren = extractChildrenArray(value);
  const children: TreeDraftNode[] = [];
  for (let i = 0; i < rawChildren.length; i += 1) {
    const converted = convertAnyJsonToTree(rawChildren[i], `項目 ${i + 1}`, depth + 1);
    if (converted) children.push(converted);
  }

  return {
    text,
    children,
    nodeColor:
      typeof value.nodeColor === 'string'
        ? value.nodeColor
        : typeof value.color === 'string'
          ? value.color
          : undefined,
    textColor: typeof value.textColor === 'string' ? value.textColor : undefined,
    fontSize: typeof value.fontSize === 'number' ? value.fontSize : undefined,
    sourceId: typeof value.id === 'string' || typeof value.id === 'number' ? String(value.id) : undefined,
  };
}

/**
 * Parses a JSON file directly into a SubjectMindMap with ZERO AI API calls.
 */
export function parseJsonToMindMap(
  rawJsonText: string,
  filename: string,
): StructuredImportResult {
  const cleaned = rawJsonText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    throw new Error('JSON 檔案內容為空，請確認檔案內容後再上傳。');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '語法錯誤';
    throw new Error(`無法解析 JSON 檔案，請確認 JSON 格式正確（${msg}）。`);
  }

  const fallbackTitle = stripExtension(filename);

  const candidates: unknown[] = [parsed];
  if (isRecord(parsed)) {
    if (isRecord(parsed.mindMap)) candidates.unshift(parsed.mindMap);
    if (isRecord(parsed.data)) candidates.push(parsed.data);
    if (isRecord(parsed.root)) candidates.push(parsed.root);
    if (isRecord(parsed.nodeData)) candidates.push(parsed.nodeData);
    if (Array.isArray(parsed.groups)) {
      for (const grp of parsed.groups) {
        if (!isRecord(grp) || !Array.isArray(grp.subjects)) continue;
        for (const subj of grp.subjects) {
          if (isRecord(subj) && isRecord(subj.mindMap)) {
            candidates.unshift(subj.mindMap);
            break;
          }
        }
      }
    }
  }

  // 1. Native Nodes SubjectMindMap with coordinates
  for (const cand of candidates) {
    const nativeMap = tryParseNativeNodesMap(cand);
    if (nativeMap) {
      return {
        mindMap: nativeMap,
        notice: '本機 JSON 原生座標直接匯入（免 AI）',
      };
    }
  }

  // 2. Flat id/parentId node list without coordinates
  for (const cand of candidates) {
    const flatTree = tryParseFlatIdParentNodes(cand, fallbackTitle);
    if (flatTree) {
      const relationHints = isRecord(cand)
        ? parseRawRelations(cand.relations ?? cand.edges ?? cand.links)
        : [];
      return {
        mindMap: layoutTreeToMindMap(flatTree, relationHints),
        notice: '本機 JSON 節點關聯直接匯入（免 AI）',
      };
    }
  }

  // 3. Recursive tree / outline JSON
  const primary =
    isRecord(parsed) && isRecord(parsed.root)
      ? parsed.root
      : isRecord(parsed) && isRecord(parsed.nodeData)
        ? parsed.nodeData
        : isRecord(parsed) && isRecord(parsed.data) && !Array.isArray(parsed.data)
          ? parsed.data
          : parsed;

  const tree = convertAnyJsonToTree(primary, fallbackTitle);
  if (!tree || (tree.children.length === 0 && !tree.text)) {
    throw new Error(
      'JSON 結構中找不到可建立的節點，建議使用含 title/text 與 children/sections 的心智圖 JSON 格式。',
    );
  }

  const relationHints = isRecord(parsed)
    ? parseRawRelations(parsed.relations ?? parsed.edges ?? parsed.links)
    : [];

  return {
    mindMap: layoutTreeToMindMap(tree, relationHints),
    notice: '本機 JSON 樹狀結構直接匯入（免 AI）',
  };
}

// =============================================================================
// CSS COLOR VARIABLE RESOLUTION FOR HTML MIND-MAP EXPORTS
// =============================================================================

function hslToHex(h: number, sPct: number, lPct: number): string {
  const s = Math.max(0, Math.min(100, sPct)) / 100;
  const l = Math.max(0, Math.min(100, lPct)) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hue = ((h % 360) + 360) % 360;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function parseCssColorString(raw: string): string | undefined {
  const s = raw.trim();
  const directHex = safeHex(s);
  if (directHex) return directHex;

  const hslMatch = s.match(
    /^hsla?\(\s*(-?\d+(?:\.\d+)?)(?:deg)?[\s,]+(\d+(?:\.\d+)?)%[\s,]+(\d+(?:\.\d+)?)%/i,
  );
  if (hslMatch) {
    return hslToHex(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3]));
  }

  const rgbMatch = s.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
  if (rgbMatch) {
    const toHex = (n: number) =>
      Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
    return `#${toHex(Number(rgbMatch[1]))}${toHex(Number(rgbMatch[2]))}${toHex(Number(rgbMatch[3]))}`.toUpperCase();
  }
  return undefined;
}

function extractCssVarsFromDoc(doc: Document): Map<string, string> {
  const vars = new Map<string, string>();
  const styles = Array.from(doc.querySelectorAll('style'))
    .map((el) => el.textContent ?? '')
    .join('\n');
  // Strip `@media (prefers-color-scheme: dark)` blocks so we capture canonical base palette variables first
  const withoutDarkMedia = styles.replace(
    /@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s*\{[\s\S]*?\}\s*\}/gi,
    '',
  );
  const regex = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;{}]+);/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(withoutDarkMedia)) !== null) {
    const name = match[1].trim();
    const val = match[2].trim();
    if (!vars.has(name)) {
      vars.set(name, val);
    }
  }
  return vars;
}

function resolveCssColorExpr(
  rawExpr: string | null | undefined,
  cssVars: ReadonlyMap<string, string>,
  depth = 0,
): string | undefined {
  if (!rawExpr || depth > 5) return undefined;
  const trimmed = rawExpr.trim();
  const varMatch = trimmed.match(/^var\(\s*(--[a-zA-Z0-9_-]+)(?:\s*,\s*([^)]+))?\s*\)$/);
  if (varMatch) {
    const resolved = cssVars.get(varMatch[1]);
    if (resolved) {
      return resolveCssColorExpr(resolved, cssVars, depth + 1);
    }
    if (varMatch[2]) {
      return resolveCssColorExpr(varMatch[2], cssVars, depth + 1);
    }
    return undefined;
  }
  return parseCssColorString(trimmed);
}

function extractBranchColorFromStyle(
  el: Element | null | undefined,
  cssVars: ReadonlyMap<string, string>,
): string | undefined {
  const styleAttr = el?.getAttribute('style');
  if (!styleAttr) return undefined;
  const propMatch = styleAttr.match(
    /(?:--bc|--branch-color|--color|border-left-color|background-color)\s*:\s*([^;]+)/i,
  );
  if (!propMatch) return undefined;
  return resolveCssColorExpr(propMatch[1], cssVars);
}

// =============================================================================
// RECURSIVE DOM MIND-MAP TREE PARSER (HTML `.branch/.card/.children` & SIMILAR)
// =============================================================================

const CHILDREN_CONTAINER_SELECTOR =
  '.children, .sub-nodes, .subtopics, .branches, .tree-children, [data-children], ul, ol';
const CARD_ELEMENT_SELECTOR =
  '.card, .node-card, .node-content, .topic, .node-box, .node-label, .mm-card, [data-node-card]';
const BRANCH_WRAPPER_SELECTOR =
  '.branch, .mindmap-node, .tree-node, .mm-node, [data-mindmap-node], [data-node]';

function isChildrenContainer(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  if (tag === 'ul' || tag === 'ol') return true;
  return el.matches(CHILDREN_CONTAINER_SELECTOR);
}

function extractCardLabelText(cardEl: Element): string {
  const clone = cardEl.cloneNode(true) as Element;
  clone
    .querySelectorAll('script, style, noscript, ul, ol, .children, .sub-nodes, .branches, .tree-children')
    .forEach((el) => el.remove());

  // Preserve distinct title + subtitle elements (e.g., `<div class="t">` + `<div class="s">`) as separate lines
  const titleEl = clone.querySelector(':scope > .t, :scope > .title, :scope > h1, :scope > h2, :scope > h3');
  const subtitleEl = clone.querySelector(':scope > .s, :scope > .subtitle, :scope > .sub, :scope > .desc');
  if (titleEl) {
    const parts: string[] = [];
    const main = cleanLabel(titleEl.textContent ?? '', 420);
    if (main) parts.push(main);
    if (subtitleEl && subtitleEl !== titleEl) {
      const sub = cleanLabel(subtitleEl.textContent ?? '', 180);
      if (sub) parts.push(sub);
    }
    if (parts.length > 0) return parts.join('\n');
  }

  // If the card has multiple direct block children, join their text with newlines
  const directBlocks = Array.from(clone.children).filter((child) => {
    const tag = child.tagName.toLowerCase();
    return tag === 'div' || tag === 'p' || /^h[1-6]$/.test(tag);
  });
  if (directBlocks.length >= 2) {
    const lines = directBlocks
      .map((el) => cleanLabel(el.textContent ?? '', 360))
      .filter(Boolean);
    if (lines.length > 0) return lines.join('\n');
  }

  return cleanLabel(clone.textContent ?? '', 520);
}

function parseDomBranchNode(
  branchEl: Element,
  cssVars: ReadonlyMap<string, string>,
  wrapperColor: string | undefined,
  depth: number,
): TreeDraftNode | null {
  if (depth > MAX_TREE_DEPTH) return null;

  const directChildren = Array.from(branchEl.children);
  const cardEl =
    directChildren.find((el) => !isChildrenContainer(el) && el.matches(CARD_ELEMENT_SELECTOR)) ??
    directChildren.find((el) => !isChildrenContainer(el) && !el.matches(BRANCH_WRAPPER_SELECTOR));
  const childrenContainer = directChildren.find((el) => isChildrenContainer(el));

  if (!cardEl && !childrenContainer) return null;

  const text = cardEl ? extractCardLabelText(cardEl) : '';
  const ownColor =
    wrapperColor ??
    extractBranchColorFromStyle(branchEl, cssVars) ??
    extractBranchColorFromStyle(cardEl, cssVars);

  const isRootCard = depth === 0 || Boolean(cardEl?.classList.contains('root'));
  const isL1Card = depth === 1 || Boolean(cardEl?.classList.contains('l1'));
  const isL2Card = depth === 2 || Boolean(cardEl?.classList.contains('l2'));
  const isNoteCard = Boolean(cardEl?.classList.contains('note'));

  // Apply branch color to Root (primary) & L1 headers so every major topic keeps its color-coding
  // while L2/L3 notes stay clean light/dark theme surface cards for maximum readability.
  let nodeColor: string | undefined;
  if (isRootCard) {
    nodeColor = ownColor ?? resolveCssColorExpr('var(--pri)', cssVars);
  } else if (isL1Card) {
    nodeColor = ownColor;
  }

  const fontSize = isRootCard ? 22 : isL1Card ? 18 : isL2Card ? 16 : isNoteCard ? 15 : undefined;

  const childNodes: TreeDraftNode[] = [];
  if (childrenContainer) {
    const tag = childrenContainer.tagName.toLowerCase();
    if (tag === 'ul' || tag === 'ol') {
      childNodes.push(...parseHtmlListElement(childrenContainer, depth + 1));
    } else {
      for (const childEl of Array.from(childrenContainer.children)) {
        const childStyleColor = extractBranchColorFromStyle(childEl, cssVars);
        const childColor = childStyleColor ?? ownColor;

        if (childEl.matches(BRANCH_WRAPPER_SELECTOR)) {
          const parsed = parseDomBranchNode(childEl, cssVars, childColor, depth + 1);
          if (parsed) childNodes.push(parsed);
          continue;
        }

        const nestedBranch = Array.from(childEl.children).find((el) =>
          el.matches(BRANCH_WRAPPER_SELECTOR),
        );
        if (nestedBranch) {
          const parsed = parseDomBranchNode(nestedBranch, cssVars, childColor, depth + 1);
          if (parsed) childNodes.push(parsed);
          continue;
        }

        // Handle direct card inside `.child` without an inner `.branch` wrapper
        const directCard = childEl.matches(CARD_ELEMENT_SELECTOR)
          ? childEl
          : Array.from(childEl.children).find((el) => el.matches(CARD_ELEMENT_SELECTOR));
        if (directCard) {
          const parsed = parseDomBranchNode(childEl, cssVars, childColor, depth + 1);
          if (parsed) {
            childNodes.push(parsed);
          } else {
            const leafText = extractCardLabelText(directCard);
            if (leafText) {
              childNodes.push({
                text: leafText,
                children: [],
                nodeColor: depth === 0 ? childColor : undefined,
              });
            }
          }
        }
      }
    }
  }

  if (!text && childNodes.length === 0) return null;
  if (!text && childNodes.length === 1) return childNodes[0];

  return {
    text: text || '主題',
    children: childNodes,
    nodeColor,
    fontSize,
  };
}

function tryParseHtmlMindMapTree(
  bodyClone: Element,
  doc: Document,
  fallbackTitle: string,
): TreeDraftNode | null {
  const cssVars = extractCssVarsFromDoc(doc);

  // Locate top-most branch roots (not nested inside another branch or children container)
  const candidateBranches = Array.from(bodyClone.querySelectorAll(BRANCH_WRAPPER_SELECTOR)).filter(
    (el) => !el.parentElement?.closest(`${BRANCH_WRAPPER_SELECTOR}, ${CHILDREN_CONTAINER_SELECTOR}`),
  );

  if (candidateBranches.length > 0) {
    const parsedRoots: TreeDraftNode[] = [];
    for (const branch of candidateBranches) {
      const tree = parseDomBranchNode(branch, cssVars, undefined, 0);
      if (tree) parsedRoots.push(tree);
    }
    if (parsedRoots.length === 1) {
      const stats = countTreeStats(parsedRoots[0]);
      if (stats.count >= 2) return parsedRoots[0];
    } else if (parsedRoots.length > 1) {
      return { text: fallbackTitle, children: parsedRoots };
    }
  }

  // Fallback structural check: any container holding a direct `.card` + `.children` pair without `.branch` class
  const containersWithChildren = Array.from(bodyClone.querySelectorAll(CHILDREN_CONTAINER_SELECTOR))
    .map((c) => c.parentElement)
    .filter((p): p is HTMLElement => Boolean(p && p !== bodyClone))
    .filter((p) => !p.parentElement?.closest(CHILDREN_CONTAINER_SELECTOR));

  const uniqueRoots = Array.from(new Set(containersWithChildren));
  if (uniqueRoots.length > 0) {
    const parsedRoots = uniqueRoots
      .map((el) => parseDomBranchNode(el, cssVars, undefined, 0))
      .filter((t): t is TreeDraftNode => Boolean(t));
    if (parsedRoots.length === 1 && countTreeStats(parsedRoots[0]).count >= 2) {
      return parsedRoots[0];
    }
    if (parsedRoots.length > 1) {
      return { text: fallbackTitle, children: parsedRoots };
    }
  }

  return null;
}

/**
 * Extracts direct own text of an HTML <li> element (excluding nested <ul>/<ol> sublists).
 */
function getListItemOwnText(li: Element): string {
  const clone = li.cloneNode(true) as Element;
  clone.querySelectorAll('ul, ol, script, style, noscript').forEach((el) => el.remove());
  return cleanLabel(clone.textContent ?? '', 420);
}

function parseHtmlListElement(listEl: Element, depth: number): TreeDraftNode[] {
  if (depth > MAX_TREE_DEPTH) return [];
  const items: TreeDraftNode[] = [];
  const directLis = Array.from(listEl.children).filter(
    (child) => child.tagName.toLowerCase() === 'li',
  );

  for (const li of directLis) {
    const text = getListItemOwnText(li);
    const childLists = Array.from(li.children).filter((child) => {
      const tag = child.tagName.toLowerCase();
      return tag === 'ul' || tag === 'ol';
    });
    const children: TreeDraftNode[] = [];
    for (const sub of childLists) {
      children.push(...parseHtmlListElement(sub, depth + 1));
    }
    if (text) {
      items.push({ text, children });
    } else if (children.length > 0) {
      items.push(...children);
    }
  }
  return items;
}

/**
 * Parses an HTML file directly into a SubjectMindMap with ZERO AI API calls.
 * Supports:
 * 1. Embedded `<script type="application/json">` mind-map data
 * 2. Recursive DOM mind-map trees (`.branch > .card + .children > .child`, Gemini/Claude HTML mind maps)
 * 3. Nested HTML list exports (XMind / FreeMind / Notion / Obsidian HTML)
 * 4. Heading hierarchy (`<h1>`..`<h6>`) + paragraphs + nested lists
 * 5. General HTML cards / SVG text fallback
 */
export function parseHtmlToMindMap(
  rawHtml: string,
  filename: string,
): StructuredImportResult {
  const cleaned = rawHtml.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    throw new Error('HTML 檔案內容為空，請確認檔案內容後再上傳。');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(cleaned, 'text/html');
  const fallbackTitle = stripExtension(filename);

  // 1. Check for embedded structured mind-map JSON inside <script type="application/json">
  const jsonScripts = Array.from(
    doc.querySelectorAll('script[type="application/json"], script[data-mindmap-json]'),
  );
  for (const script of jsonScripts) {
    const content = script.textContent?.trim();
    if (!content || content.length < 10) continue;
    try {
      const fromJson = parseJsonToMindMap(content, filename);
      if (fromJson.mindMap.nodes.length >= 2) {
        return {
          mindMap: fromJson.mindMap,
          notice: '本機 HTML 內嵌資料直接匯入（免 AI）',
        };
      }
    } catch {
      // Continue to DOM parsing
    }
  }

  // Strip non-content noise from a cloned body
  const bodyClone = (doc.body ?? doc.documentElement).cloneNode(true) as Element;
  bodyClone
    .querySelectorAll('script, style, noscript, template, nav, footer, iframe')
    .forEach((el) => el.remove());

  const docTitle = cleanLabel(doc.title, 80);
  const firstH1 = bodyClone.querySelector('h1');
  const rootTitle = cleanLabel(firstH1?.textContent ?? '', 80) || docTitle || fallbackTitle;

  // 2. Recursive DOM mind-map tree (e.g., `.branch > .card + .children > .child`, pure HTML mind-map exports)
  const domMindMapTree = tryParseHtmlMindMapTree(bodyClone, doc, rootTitle);
  if (domMindMapTree) {
    return {
      mindMap: layoutTreeToMindMap(domMindMapTree, [], true),
      notice: '本機 HTML 心智圖樹狀結構完整匯入（免 AI）',
    };
  }

  const headings = Array.from(bodyClone.querySelectorAll('h1, h2, h3, h4, h5, h6'));
  const topLists = Array.from(bodyClone.querySelectorAll('ul, ol')).filter(
    (list) => !list.parentElement?.closest('ul, ol'),
  );

  // 3. Pure nested list mind map (e.g., <h1>Title</h1> + nested <ul><li>...)
  if (headings.length <= 1 && topLists.length > 0) {
    const listChildren: TreeDraftNode[] = [];
    for (const list of topLists) {
      listChildren.push(...parseHtmlListElement(list, 1));
    }
    if (listChildren.length > 0) {
      const rootTree: TreeDraftNode =
        listChildren.length === 1 && listChildren[0].children.length > 0 && !firstH1
          ? listChildren[0]
          : { text: rootTitle, children: listChildren };
      return {
        mindMap: layoutTreeToMindMap(rootTree, [], true),
        notice: '本機 HTML 清單階層直接匯入（免 AI）',
      };
    }
  }

  // 4. Heading hierarchy + lists + concise paragraphs (study guides, articles, Gemini HTML notes)
  if (headings.length >= 2) {
    const rootTree: TreeDraftNode = { text: rootTitle, children: [] };
    const stack: Array<{ level: number; node: TreeDraftNode }> = [{ level: 0, node: rootTree }];

    const walker = doc.createTreeWalker(bodyClone, NodeFilter.SHOW_ELEMENT);
    let current = walker.nextNode() as Element | null;
    while (current) {
      const tag = current.tagName.toLowerCase();

      if (/^h[1-6]$/.test(tag)) {
        const level = Number(tag[1]);
        const headingText = cleanLabel(current.textContent ?? '', 180);
        if (headingText && !(current === firstH1 && headingText === rootTitle)) {
          while (stack.length > 1 && stack[stack.length - 1].level >= level) {
            stack.pop();
          }
          const newNode: TreeDraftNode = { text: headingText, children: [] };
          stack[stack.length - 1].node.children.push(newNode);
          stack.push({ level, node: newNode });
        }
      } else if ((tag === 'ul' || tag === 'ol') && !current.parentElement?.closest('ul, ol')) {
        const listNodes = parseHtmlListElement(current, stack.length);
        stack[stack.length - 1].node.children.push(...listNodes);
      } else if (tag === 'p' && !current.closest('li')) {
        const pText = cleanLabel(current.textContent ?? '', 360);
        if (pText.length >= 3 && stack[stack.length - 1].node.children.length < 24) {
          stack[stack.length - 1].node.children.push({ text: pText, children: [] });
        }
      }

      current = walker.nextNode() as Element | null;
    }

    if (rootTree.children.length > 0) {
      return {
        mindMap: layoutTreeToMindMap(rootTree, [], true),
        notice: '本機 HTML 標題階層直接匯入（免 AI）',
      };
    }
  }

  // 5. Fallback: SVG <text> or visible block text lines
  const svgTexts = Array.from(bodyClone.querySelectorAll('svg text'))
    .map((el) => cleanLabel(el.textContent ?? '', 180))
    .filter((t) => t.length >= 2);
  const blockTexts = Array.from(bodyClone.querySelectorAll('p, li, dt, dd, td, th, div'))
    .filter((el) => el.children.length === 0)
    .map((el) => cleanLabel(el.textContent ?? '', 260))
    .filter((t) => t.length >= 2);

  const uniqueLines = Array.from(new Set(svgTexts.length >= 3 ? svgTexts : blockTexts)).slice(
    0,
    64,
  );

  if (uniqueLines.length === 0) {
    throw new Error('HTML 檔案中找不到可匯入的文字或結構，請確認是否為空白網頁。');
  }

  const chunkSize = Math.max(2, Math.ceil(uniqueLines.length / 4));
  const sections = [];
  for (let i = 0; i < uniqueLines.length; i += chunkSize) {
    const slice = uniqueLines.slice(i, i + chunkSize);
    sections.push({
      heading: slice[0],
      points: slice.slice(1),
    });
  }

  return {
    mindMap: layoutOutlineToMindMap(rootTitle, sections),
    notice: '本機 HTML 內容直接解析（免 AI）',
  };
}
