import type {
  BranchDirection,
  MindMapNode,
  MindMapRelation,
  SubjectMindMap,
} from '../types';
import { addBalancedBranchNode, layoutOutlineToMindMap } from '../hooks/useMindMapLayout';
import { normalizeHexColor } from './colorUtils';

function safeHex(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return normalizeHexColor(value) ?? undefined;
}

const MAX_IMPORTED_NODES = 260;
const MAX_TREE_DEPTH = 6;
const FOUR_DIRECTIONS: readonly BranchDirection[] = ['right', 'left', 'bottom', 'top'];
const RELATION_COLORS = ['#B33A2B', '#346273', '#3B6B52', '#8C5332'];

interface TreeDraftNode {
  readonly text: string;
  readonly children: TreeDraftNode[];
  readonly nodeColor?: string;
  readonly textColor?: string;
  readonly fontSize?: number;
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

function cleanLabel(raw: unknown, maxLen = 80): string {
  if (typeof raw !== 'string') return '';
  const collapsed = raw.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
  if (!collapsed) return '';
  return collapsed.length > maxLen ? `${collapsed.slice(0, maxLen - 1)}…` : collapsed;
}

function extractNodeText(obj: Record<string, unknown>): string {
  const keys = ['text', 'title', 'topic', 'name', 'label', 'heading', 'content', 'summary', 'value'];
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      return cleanLabel(val, 96);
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
    const label = cleanLabel(item.label ?? item.text ?? item.title ?? '', 32);
    const color = safeHex(item.color);
    results.push({ sourceRef, targetRef, label, color });
  }
  return results;
}

/**
 * Lays out an arbitrary-depth TreeDraftNode into a balanced 4-directional SubjectMindMap
 * with zero node overlap.
 */
function layoutTreeToMindMap(
  rootTree: TreeDraftNode,
  relationHints: readonly RawRelationHint[] = [],
): SubjectMindMap {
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
        label: cleanLabel(raw.label ?? '', 40),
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
    const text = cleanLabel(value, 96);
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
 * Supports:
 * 1. Native Nodes SubjectMindMap / workspace backup JSON
 * 2. Flat `{ nodes: [{ id, parentId, text }] }`
 * 3. Outline `{ title, sections: [{ heading, points }], relations? }`
 * 4. Standard recursive tree JSON (`{ title/name/topic/text, children/branches/items }`, jsMind, XMind, MindElixir, Gemini/ChatGPT JSON)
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

  // Unwrap common containers: { mindMap }, { data }, { root }, { nodeData }, or Nodes workspace backup { groups }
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

/**
 * Extracts direct own text of an HTML <li> element (excluding nested <ul>/<ol> sublists).
 */
function getListItemOwnText(li: Element): string {
  const clone = li.cloneNode(true) as Element;
  clone.querySelectorAll('ul, ol, script, style, noscript').forEach((el) => el.remove());
  return cleanLabel(clone.textContent ?? '', 96);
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
 * 2. Heading hierarchy (`<h1>`..`<h6>`) + paragraphs + nested `<ul>`/`<ol>` lists
 * 3. Nested HTML list exports (XMind / FreeMind / Notion / Obsidian / Gemini HTML)
 * 4. General HTML cards / SVG text fallback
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

  const docTitle = cleanLabel(doc.title, 48);
  const firstH1 = bodyClone.querySelector('h1');
  const rootTitle = cleanLabel(firstH1?.textContent ?? '', 48) || docTitle || fallbackTitle;

  const headings = Array.from(bodyClone.querySelectorAll('h1, h2, h3, h4, h5, h6'));
  const topLists = Array.from(bodyClone.querySelectorAll('ul, ol')).filter(
    (list) => !list.parentElement?.closest('ul, ol'),
  );

  // 2. Pure nested list mind map (e.g., <h1>Title</h1> + nested <ul><li>...)
  if (headings.length <= 1 && topLists.length > 0) {
    const listChildren: TreeDraftNode[] = [];
    for (const list of topLists) {
      listChildren.push(...parseHtmlListElement(list, 1));
    }
    if (listChildren.length > 0) {
      // If there's a single root <li> wrapping the whole map and no distinct h1, promote it
      const rootTree: TreeDraftNode =
        listChildren.length === 1 && listChildren[0].children.length > 0 && !firstH1
          ? listChildren[0]
          : { text: rootTitle, children: listChildren };
      return {
        mindMap: layoutTreeToMindMap(rootTree),
        notice: '本機 HTML 清單階層直接匯入（免 AI）',
      };
    }
  }

  // 3. Heading hierarchy + lists + concise paragraphs (study guides, articles, Gemini HTML notes)
  if (headings.length >= 2) {
    const rootTree: TreeDraftNode = { text: rootTitle, children: [] };
    const stack: Array<{ level: number; node: TreeDraftNode }> = [{ level: 0, node: rootTree }];

    const walker = doc.createTreeWalker(bodyClone, NodeFilter.SHOW_ELEMENT);
    let current = walker.nextNode() as Element | null;
    while (current) {
      const tag = current.tagName.toLowerCase();

      if (/^h[1-6]$/.test(tag)) {
        const level = Number(tag[1]);
        const headingText = cleanLabel(current.textContent ?? '', 72);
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
        const pText = cleanLabel(current.textContent ?? '', 84);
        if (pText.length >= 3 && stack[stack.length - 1].node.children.length < 12) {
          stack[stack.length - 1].node.children.push({ text: pText, children: [] });
        }
      }

      current = walker.nextNode() as Element | null;
    }

    if (rootTree.children.length > 0) {
      return {
        mindMap: layoutTreeToMindMap(rootTree),
        notice: '本機 HTML 標題階層直接匯入（免 AI）',
      };
    }
  }

  // 4. Fallback: SVG <text> or visible block text lines
  const svgTexts = Array.from(bodyClone.querySelectorAll('svg text'))
    .map((el) => cleanLabel(el.textContent ?? '', 64))
    .filter((t) => t.length >= 2);
  const blockTexts = Array.from(bodyClone.querySelectorAll('p, li, dt, dd, td, th, div'))
    .filter((el) => el.children.length === 0)
    .map((el) => cleanLabel(el.textContent ?? '', 72))
    .filter((t) => t.length >= 2);

  const uniqueLines = Array.from(new Set(svgTexts.length >= 3 ? svgTexts : blockTexts)).slice(
    0,
    48,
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
