import { useCallback, useState } from 'react';
import { jsPDF } from 'jspdf';
import type { MindMapRelation, SubjectMindMap } from '../types';
import {
  backendParsePdfWithAi,
  callUniversalAiPdfDirect,
  CLAUDE_INLINE_MAX_BYTES,
  detectAiProvider,
  GEMINI_FILES_API_MAX_BYTES,
  GEMINI_INLINE_MAX_BYTES,
  MAX_PDF_UPLOAD_BYTES,
  type AiPdfOutline,
} from '../services/collabClient';
import {
  estimateNodeBounds,
  getBranchBezierGeometry,
  getRelationCurveGeometry,
  layoutOutlineToMindMap,
  type OutlineSection,
} from './useMindMapLayout';
import {
  DARK_SURFACE_INK,
  deriveNodeBorderColor,
  isDarkHexColor,
  LIGHT_SURFACE_INK,
  normalizeHexColor,
} from '../utils/colorUtils';
import {
  parseHtmlToMindMap,
  parseJsonToMindMap,
} from '../utils/structuredMindMapImport';
import { buildVariableWidthStrokePath } from '../utils/penStrokeEngine';

export interface PdfImportOptions {
  readonly serverUrl?: string;
  readonly backendOnline?: boolean;
  readonly aiBackendConfigured?: boolean;
  readonly geminiApiKey?: string;
  readonly aiApiKey?: string;
  readonly aiApiBaseUrl?: string;
  readonly aiModel?: string;
}

export interface PdfImportOutcome {
  readonly mindMap: SubjectMindMap;
  readonly source: 'gemini-ai' | 'local-pdfjs' | 'local-json' | 'local-html' | 'sample';
  readonly model?: string;
  readonly notice?: string;
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Safely encodes an ArrayBuffer into base64 in chunks (avoids call stack overflow on multi-MB PDFs).
 */
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Converts a real AI-extracted outline (title, sections, semantic cross-branch relations)
 * into a zero-overlap 4-directional mind map using our recursive subtree layout engine.
 */
export function buildMindMapFromAiOutline(outline: AiPdfOutline): SubjectMindMap {
  const baseMap = layoutOutlineToMindMap(outline.title, outline.sections);

  if (!outline.relations || outline.relations.length === 0) {
    return baseMap;
  }

  const root = baseMap.nodes.find((n) => n.isRoot) ?? baseMap.nodes[0];
  if (!root) return baseMap;

  const sectionNodes = baseMap.nodes.filter((n) => n.parentId === root.id);
  const relationColors = ['#B33A2B', '#346273', '#3B6B52', '#8C5332'];
  const aiRelations: MindMapRelation[] = [];

  outline.relations.forEach((rel, idx) => {
    const sourceNode = sectionNodes[rel.fromIndex];
    const targetNode = sectionNodes[rel.toIndex];
    if (!sourceNode || !targetNode || sourceNode.id === targetNode.id) return;
    aiRelations.push({
      id: `rel-gemini-${Date.now()}-${idx}`,
      sourceId: sourceNode.id,
      targetId: targetNode.id,
      label: rel.label,
      curveOffset: idx % 2 === 0 ? -68 : 64,
      color: relationColors[idx % relationColors.length],
    });
  });

  if (aiRelations.length === 0) {
    return baseMap;
  }

  return {
    ...baseMap,
    relations: aiRelations,
  };
}

/**
 * Fallback parser that extracts readable text chunks from raw PDF bytes
 * when pdf.js worker cannot spin up in a restricted single-file sandbox.
 */
function fallbackExtractTextFromPdfBytes(buffer: ArrayBuffer): string {
  const raw = new TextDecoder('latin1').decode(buffer);
  const matches = raw.match(/\(([^()]{3,160})\)/g) ?? [];
  const cleaned = matches
    .map((m) => m.slice(1, -1).replace(/\\([()\\])/g, '$1'))
    .filter((s) => /[\w\u4e00-\u9fff]/.test(s))
    .join('\n');
  return cleaned;
}

/**
 * Parses extracted raw text (from local pdf.js text extraction or sample lecture notes) into a
 * structured mind-map outline with title + hierarchical sections + points.
 */
export function synthesizeMindMapFromText(
  rawText: string,
  fallbackTitle: string,
): SubjectMindMap {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return layoutOutlineToMindMap(fallbackTitle.replace(/\.pdf$/i, ''), [
      { heading: '掃描型 PDF 偵測', points: ['此檔案未含可擷取純文字層', '請填入 Gemini API Key 啟用視覺多模態解析'] },
      { heading: '文件閱讀重點', points: ['可手動點擊「＋」增補章節分支', '或於上方設定 AI 金鑰重新匯入'] },
    ]);
  }

  const title = lines[0].length <= 30 ? lines[0] : fallbackTitle.replace(/\.pdf$/i, '');
  const sections: OutlineSection[] = [];
  let currentHeading = '';
  let currentPoints: string[] = [];

  const headingRegex = /^(?:[一二三四五六七八九十]+[、.．]|第[一二三四五六七八九十\d]+[章節部篇]|\d+[.、)）]\s*|[A-Z][.)]\s*|#{1,3}\s+)/;

  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    const cleanLine = line.replace(/^[-•·*●▪]\s*/, '').trim();
    if (!cleanLine) continue;

    if (headingRegex.test(line) && line.length <= 36) {
      if (currentHeading) {
        sections.push({ heading: currentHeading, points: currentPoints });
      }
      currentHeading = cleanLine;
      currentPoints = [];
    } else if (!currentHeading) {
      currentHeading = cleanLine.slice(0, 22);
    } else {
      currentPoints.push(cleanLine);
    }
  }

  if (currentHeading) {
    sections.push({ heading: currentHeading, points: currentPoints });
  }

  if (sections.length < 2) {
    const sentences = rawText
      .split(/[。！？.!?\n]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 4);
    const chunked: OutlineSection[] = [];
    const labels = ['一、核心主旨', '二、重點梳理', '三、關鍵推導', '四、延伸應用'];
    for (let idx = 0; idx < 4; idx += 1) {
      const slice = sentences.slice(idx * 2, idx * 2 + 2);
      if (slice.length > 0) {
        chunked.push({ heading: labels[idx], points: slice });
      }
    }
    return layoutOutlineToMindMap(title, chunked.length > 0 ? chunked : sections);
  }

  return layoutOutlineToMindMap(title, sections);
}

const MAX_LOCAL_EXTRACT_PAGES = 120;
const MAX_VISION_RENDER_PAGES = 12;

async function loadPdfJsWithWorker() {
  const pdfjs = await import('pdfjs-dist');
  const g = globalThis as Record<string, unknown>;
  if (!g.pdfjsWorker) {
    const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs');
    g.pdfjsWorker = workerMod;
  }
  return pdfjs;
}

function computeSampledPageNumbers(totalPages: number, limit: number): readonly number[] {
  if (totalPages <= limit) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const picked = new Set<number>();
  const headCount = Math.min(12, Math.floor(limit * 0.25));
  const tailCount = Math.min(6, Math.floor(limit * 0.15));
  for (let p = 1; p <= headCount; p += 1) picked.add(p);
  for (let p = Math.max(1, totalPages - tailCount + 1); p <= totalPages; p += 1) picked.add(p);

  const remaining = limit - picked.size;
  const midStart = headCount + 1;
  const midEnd = Math.max(midStart, totalPages - tailCount);
  const span = midEnd - midStart;
  for (let i = 0; i < remaining; i += 1) {
    const ratio = remaining <= 1 ? 0.5 : i / (remaining - 1);
    const pageNo = Math.max(1, Math.min(totalPages, Math.round(midStart + span * ratio)));
    picked.add(pageNo);
  }
  return Array.from(picked).sort((a, b) => a - b);
}

interface ExtractedPdfContent {
  readonly text: string;
  readonly numPages: number;
  readonly extractedPages: number;
}

async function extractLocalPdfContent(
  arrayBuffer: ArrayBuffer,
  onProgress?: (status: string) => void,
): Promise<ExtractedPdfContent> {
  try {
    onProgress?.('正在載入本機 PDF 解析引擎⋯');
    const pdfjs = await loadPdfJsWithWorker();
    // Pass a copy because pdf.js may transfer/detach the underlying typed array buffer
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(arrayBuffer.slice(0)),
      useWorkerFetch: false,
      isEvalSupported: false,
    });
    const pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;
    const pagesToRead = computeSampledPageNumbers(totalPages, MAX_LOCAL_EXTRACT_PAGES);
    const pageTexts: string[] = [];

    for (let i = 0; i < pagesToRead.length; i += 1) {
      const pageNo = pagesToRead[i];
      if (i === 0 || i % 8 === 0 || i === pagesToRead.length - 1) {
        onProgress?.(`正在擷取 PDF 文字（第 ${i + 1} / ${pagesToRead.length} 頁，總計 ${totalPages} 頁）⋯`);
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      }
      const page = await pdfDoc.getPage(pageNo);
      const content = await page.getTextContent();
      const lineStr = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (lineStr) {
        pageTexts.push(`[第 ${pageNo} 頁]\n${lineStr}`);
      }
    }
    await pdfDoc.destroy();
    return {
      text: pageTexts.join('\n\n'),
      numPages: totalPages,
      extractedPages: pagesToRead.length,
    };
  } catch {
    return {
      text: fallbackExtractTextFromPdfBytes(arrayBuffer),
      numPages: 0,
      extractedPages: 0,
    };
  }
}

async function renderPdfSamplePagesToJpeg(
  arrayBuffer: ArrayBuffer,
  maxPages = MAX_VISION_RENDER_PAGES,
  onProgress?: (status: string) => void,
): Promise<readonly string[]> {
  try {
    onProgress?.('偵測為掃描圖檔 PDF，正在壓縮代表性頁面供 AI 視覺辨識⋯');
    const pdfjs = await loadPdfJsWithWorker();
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(arrayBuffer.slice(0)),
      useWorkerFetch: false,
      isEvalSupported: false,
    });
    const pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;
    const pagesToRender = computeSampledPageNumbers(totalPages, maxPages);
    const imagesBase64: string[] = [];

    for (let i = 0; i < pagesToRender.length; i += 1) {
      const pageNo = pagesToRender[i];
      onProgress?.(`正在渲染掃描頁面（${i + 1} / ${pagesToRender.length} 頁）⋯`);
      const page = await pdfDoc.getPage(pageNo);
      const baseViewport = page.getViewport({ scale: 1 });
      const maxSide = Math.max(baseViewport.width, baseViewport.height, 1);
      const targetScale = Math.min(1.5, 1100 / maxSide);
      const viewport = page.getViewport({ scale: targetScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;
      const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      const cleanBase64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
      if (cleanBase64) {
        imagesBase64.push(cleanBase64);
      }
      // Yield to keep spinner animation responsive
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    }

    await pdfDoc.destroy();
    return imagesBase64;
  } catch {
    return [];
  }
}

export function usePdfMindMap() {
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState('');

  const exportMindMapToPdf = useCallback(
    async (
      subjectName: string,
      groupName: string,
      mindMap: SubjectMindMap,
    ): Promise<{ readonly ok: boolean; readonly filename?: string; readonly blob?: Blob }> => {
      setIsExporting(true);
      try {
        let minX = -460;
        let maxX = 460;
        let minY = -300;
        let maxY = 300;

        mindMap.nodes.forEach((n) => {
          const bounds = estimateNodeBounds(n);
          const halfW = Math.max(160, bounds.width / 2 + 24);
          const halfH = Math.max(80, bounds.height / 2 + 24);
          minX = Math.min(minX, n.x - halfW);
          maxX = Math.max(maxX, n.x + halfW);
          minY = Math.min(minY, n.y - halfH);
          maxY = Math.max(maxY, n.y + halfH);
        });

        mindMap.images.forEach((img) => {
          minX = Math.min(minX, img.x - 40);
          maxX = Math.max(maxX, img.x + img.width + 40);
          minY = Math.min(minY, img.y - 40);
          maxY = Math.max(maxY, img.y + img.height + 60);
        });

        (mindMap.notes ?? []).forEach((note) => {
          minX = Math.min(minX, note.x - 40);
          maxX = Math.max(maxX, note.x + note.width + 40);
          minY = Math.min(minY, note.y - 40);
          maxY = Math.max(maxY, note.y + note.height + 40);
        });

        mindMap.strokes.forEach((stroke) => {
          stroke.points.forEach((pt) => {
            minX = Math.min(minX, pt.x - 30);
            maxX = Math.max(maxX, pt.x + 30);
            minY = Math.min(minY, pt.y - 30);
            maxY = Math.max(maxY, pt.y + 30);
          });
        });

        const pad = 90;
        const contentW = maxX - minX + pad * 2;
        const contentH = maxY - minY + pad * 2;
        const scale = 2;

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1600, Math.round(contentW * scale));
        canvas.height = Math.max(1080, Math.round(contentH * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return { ok: false };

        ctx.fillStyle = '#FAF6EE';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.strokeStyle = 'rgba(142, 115, 66, 0.35)';
        ctx.lineWidth = 3;
        ctx.strokeRect(28, 28, canvas.width - 56, canvas.height - 56);
        ctx.strokeStyle = 'rgba(142, 115, 66, 0.16)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(38, 38, canvas.width - 76, canvas.height - 76);

        const pdfFontStack =
          '"Inter", "Noto Sans TC", "PingFang TC", -apple-system, BlinkMacSystemFont, sans-serif';

        ctx.fillStyle = '#221F1D';
        ctx.font = `bold 34px ${pdfFontStack}`;
        ctx.fillText(`Nodes · ${groupName} — ${subjectName}`, 64, 86);
        ctx.fillStyle = '#736D67';
        ctx.font = `20px ${pdfFontStack}`;
        ctx.fillText(new Date().toLocaleDateString('zh-TW'), canvas.width - 210, 84);

        const fitScale = Math.min(
          (canvas.width - 140) / contentW,
          (canvas.height - 180) / contentH,
        );
        const offsetX = (canvas.width - contentW * fitScale) / 2 - (minX - pad) * fitScale;
        const offsetY =
          110 + (canvas.height - 150 - contentH * fitScale) / 2 - (minY - pad) * fitScale;

        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.scale(fitScale, fitScale);

        for (const item of mindMap.images) {
          ctx.save();
          ctx.fillStyle = '#EFE5D1';
          ctx.strokeStyle = '#8E7342';
          ctx.lineWidth = 2.5;
          drawRoundedRect(ctx, item.x - 10, item.y - 10, item.width + 20, item.height + 38, 6);
          ctx.fill();
          ctx.stroke();

          const imgEl = await loadImageElement(item.src);
          if (imgEl) {
            ctx.drawImage(imgEl, item.x, item.y, item.width, item.height);
          }
          if (item.caption) {
            ctx.fillStyle = '#5C5A54';
            ctx.font = `14px ${pdfFontStack}`;
            ctx.textAlign = 'center';
            ctx.fillText(item.caption, item.x + item.width / 2, item.y + item.height + 20);
          }
          ctx.restore();
        }

        // Render Free-Typing Notebook Template Sheets
        for (const note of mindMap.notes ?? []) {
          ctx.save();
          ctx.fillStyle = note.paperColor || '#FBF8F1';
          ctx.strokeStyle = '#D5CFC3';
          ctx.lineWidth = 1.6;
          drawRoundedRect(ctx, note.x, note.y, note.width, note.height, 14);
          ctx.fill();
          ctx.stroke();
          ctx.clip();

          const headerH = 44;
          ctx.fillStyle = 'rgba(240, 235, 224, 0.72)';
          ctx.fillRect(note.x, note.y, note.width, headerH);
          ctx.strokeStyle = 'rgba(148, 138, 118, 0.35)';
          ctx.beginPath();
          ctx.moveTo(note.x, note.y + headerH);
          ctx.lineTo(note.x + note.width, note.y + headerH);
          ctx.stroke();

          ctx.fillStyle = '#221F1D';
          ctx.font = `600 15px ${pdfFontStack}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(note.title || '自由筆記', note.x + 16, note.y + headerH / 2);

          const fontSize = note.fontSize || 17;
          const lineH = Math.round(fontSize * 1.72);
          if (note.paperStyle === 'lined' || note.paperStyle === 'cornell') {
            ctx.strokeStyle = 'rgba(148, 138, 118, 0.25)';
            ctx.lineWidth = 1;
            for (let ly = note.y + headerH + lineH; ly < note.y + note.height; ly += lineH) {
              ctx.beginPath();
              ctx.moveTo(note.x, ly);
              ctx.lineTo(note.x + note.width, ly);
              ctx.stroke();
            }
          } else if (note.paperStyle === 'grid') {
            ctx.strokeStyle = 'rgba(148, 138, 118, 0.18)';
            ctx.lineWidth = 1;
            for (let gx = note.x + 24; gx < note.x + note.width; gx += 24) {
              ctx.beginPath();
              ctx.moveTo(gx, note.y + headerH);
              ctx.lineTo(gx, note.y + note.height);
              ctx.stroke();
            }
            for (let gy = note.y + headerH + 24; gy < note.y + note.height; gy += 24) {
              ctx.beginPath();
              ctx.moveTo(note.x, gy);
              ctx.lineTo(note.x + note.width, gy);
              ctx.stroke();
            }
          }

          ctx.fillStyle = '#221F1D';
          ctx.font = `${fontSize}px ${pdfFontStack}`;
          ctx.textBaseline = 'top';
          const drawWrappedBlock = (text: string, bx: number, by: number, bw: number, maxYLimit: number) => {
            let cy = by;
            for (const rawLine of (text || '').split('\n')) {
              const chars = Array.from(rawLine);
              let current = '';
              if (chars.length === 0) {
                cy += lineH;
                continue;
              }
              for (const ch of chars) {
                const candidate = current + ch;
                if (ctx.measureText(candidate).width > bw && current.length > 0) {
                  if (cy <= maxYLimit) ctx.fillText(current, bx, cy);
                  cy += lineH;
                  current = ch;
                } else {
                  current = candidate;
                }
              }
              if (current && cy <= maxYLimit) {
                ctx.fillText(current, bx, cy);
              }
              cy += lineH;
            }
          };

          if (note.paperStyle === 'cornell') {
            const cueW = Math.round(note.width * 0.3);
            const summaryH = Math.round(Math.min(130, note.height * 0.24));
            const mainBottom = note.y + note.height - summaryH;
            ctx.strokeStyle = 'rgba(179, 58, 43, 0.32)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(note.x + cueW, note.y + headerH);
            ctx.lineTo(note.x + cueW, mainBottom);
            ctx.moveTo(note.x, mainBottom);
            ctx.lineTo(note.x + note.width, mainBottom);
            ctx.stroke();
            drawWrappedBlock(note.cueContent || '', note.x + 12, note.y + headerH + 10, cueW - 24, mainBottom - lineH);
            drawWrappedBlock(note.content || '', note.x + cueW + 14, note.y + headerH + 10, note.width - cueW - 28, mainBottom - lineH);
            drawWrappedBlock(note.summaryContent || '', note.x + 14, mainBottom + 10, note.width - 28, note.y + note.height - lineH);
          } else {
            drawWrappedBlock(note.content || '', note.x + 16, note.y + headerH + 10, note.width - 32, note.y + note.height - lineH);
          }
          ctx.restore();
        }

        const nodeMap = new Map(mindMap.nodes.map((n) => [n.id, n]));
        mindMap.nodes.forEach((node) => {
          if (!node.parentId) return;
          const parent = nodeMap.get(node.parentId);
          if (!parent) return;
          const geom = getBranchBezierGeometry(parent, node);
          const p2d = new Path2D(geom.path);
          ctx.save();
          ctx.strokeStyle = node.branchColor || 'rgba(92, 72, 39, 0.55)';
          ctx.lineWidth = 2.4;
          ctx.stroke(p2d);
          if (node.branchLabel && node.branchLabel.trim()) {
            const labelFontSize = node.branchFontSize || 13;
            ctx.fillStyle = node.branchColor || '#5C4827';
            ctx.font = `${labelFontSize}px ${pdfFontStack}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(node.branchLabel.trim(), geom.labelX, geom.labelY);
          }
          ctx.restore();
        });

        mindMap.relations.forEach((rel) => {
          const source = nodeMap.get(rel.sourceId);
          const target = nodeMap.get(rel.targetId);
          if (!source || !target) return;
          const geom = getRelationCurveGeometry(source, target, rel.curveOffset, rel);
          ctx.save();
          ctx.strokeStyle = rel.color || '#B33A2B';
          ctx.lineWidth = 2;
          ctx.setLineDash([7, 5]);
          ctx.stroke(new Path2D(geom.path));
          ctx.setLineDash([]);
          if (rel.label) {
            const relFontSize = rel.fontSize || 14;
            ctx.fillStyle = rel.color || '#B33A2B';
            ctx.font = `${relFontSize}px ${pdfFontStack}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(rel.label, geom.labelX, geom.labelY);
          }
          ctx.restore();
        });

        mindMap.nodes.forEach((node) => {
          const fontSize = node.fontSize || 18;
          const label = node.text || '請輸入文本';
          ctx.save();
          ctx.font = `${node.isRoot ? 'bold ' : ''}${fontSize}px ${pdfFontStack}`;
          const textMetrics = ctx.measureText(label);
          const hasCustomW = typeof node.width === 'number' && node.width > 0;
          const hasCustomH = typeof node.height === 'number' && node.height > 0;
          const boxW = hasCustomW ? node.width! : Math.max(124, Math.min(280, textMetrics.width + 44));
          const innerMaxW = Math.max(48, boxW - 28);

          // Wrap text by explicit newlines and card inner width
          const wrappedLines: string[] = [];
          label.split('\n').forEach((paragraph) => {
            let line = '';
            for (const ch of Array.from(paragraph)) {
              const candidate = line + ch;
              if (line && ctx.measureText(candidate).width > innerMaxW) {
                wrappedLines.push(line);
                line = ch;
              } else {
                line = candidate;
              }
            }
            wrappedLines.push(line || '');
          });

          const lineHeight = Math.round(fontSize * 1.38);
          const autoBoxH = Math.max(46, wrappedLines.length * lineHeight + 24);
          const boxH = hasCustomH ? node.height! : autoBoxH;

          const customFill = normalizeHexColor(node.nodeColor);
          ctx.fillStyle = customFill ?? (node.isRoot ? '#FCF0CE' : '#FFFFFF');
          ctx.strokeStyle = customFill
            ? deriveNodeBorderColor(customFill)
            : node.isRoot
              ? '#D6A848'
              : '#DFD8CE';
          ctx.lineWidth = node.isRoot ? 2.5 : 1.5;
          drawRoundedRect(ctx, node.x - boxW / 2, node.y - boxH / 2, boxW, boxH, 12);
          ctx.fill();
          ctx.stroke();

          const normTextColor = (node.textColor || LIGHT_SURFACE_INK).toUpperCase();
          const isDefaultInk = normTextColor === LIGHT_SURFACE_INK || normTextColor === '#1E1D1B';
          ctx.fillStyle =
            customFill && isDefaultInk
              ? isDarkHexColor(customFill)
                ? DARK_SURFACE_INK
                : LIGHT_SURFACE_INK
              : node.textColor || LIGHT_SURFACE_INK;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const totalTextH = wrappedLines.length * lineHeight;
          const firstLineY = node.y - totalTextH / 2 + lineHeight / 2;
          wrappedLines.forEach((line, idx) => {
            ctx.fillText(line, node.x, firstLineY + idx * lineHeight);
          });
          ctx.restore();
        });

        // Render highlighter strokes ABOVE nodes using multiply blend so node text stays crisp
        mindMap.strokes
          .filter((s) => s.tool === 'highlighter')
          .forEach((stroke) => {
            if (stroke.points.length < 2) return;
            ctx.save();
            ctx.globalCompositeOperation = 'multiply';
            ctx.globalAlpha = typeof stroke.opacity === 'number' ? stroke.opacity : 0.85;
            ctx.beginPath();
            ctx.strokeStyle = stroke.color;
            ctx.lineWidth = stroke.size;
            ctx.lineCap = 'butt';
            ctx.lineJoin = 'round';
            ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
            stroke.points.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
            ctx.stroke();
            ctx.restore();
          });

        // Render brush / fountain / ball strokes ABOVE nodes (with variable-width outline support)
        mindMap.strokes
          .filter((s) => s.tool === 'brush')
          .forEach((stroke) => {
            if (stroke.points.length === 0) return;
            ctx.save();
            ctx.globalAlpha = typeof stroke.opacity === 'number' ? stroke.opacity : 0.94;
            const variablePath = buildVariableWidthStrokePath(stroke);
            if (variablePath) {
              ctx.fillStyle = stroke.color;
              ctx.fill(new Path2D(variablePath));
            } else if (stroke.points.length >= 2) {
              ctx.beginPath();
              ctx.strokeStyle = stroke.color;
              ctx.lineWidth = stroke.size;
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
              stroke.points.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
              ctx.stroke();
            }
            ctx.restore();
          });

        ctx.restore();

        const imgData = canvas.toDataURL('image/png', 0.96);
        const pdf = new jsPDF({
          orientation: 'landscape',
          unit: 'mm',
          format: 'a4',
        });
        const pageW = pdf.internal.pageSize.getWidth();
        const pageH = pdf.internal.pageSize.getHeight();
        pdf.addImage(imgData, 'PNG', 0, 0, pageW, pageH);
        const filename = `Nodes_${subjectName}_心智圖.pdf`;
        const blob = pdf.output('blob');
        pdf.save(filename);
        return { ok: true, filename, blob };
      } finally {
        setIsExporting(false);
      }
    },
    [],
  );

  const importPdfFileToMindMap = useCallback(
    async (file: File, options?: PdfImportOptions): Promise<PdfImportOutcome> => {
      setIsImporting(true);
      const lowerName = file.name.toLowerCase();
      const isJsonFile =
        lowerName.endsWith('.json') || file.type === 'application/json';
      const isHtmlFile =
        lowerName.endsWith('.html') ||
        lowerName.endsWith('.htm') ||
        lowerName.endsWith('.xhtml') ||
        file.type === 'text/html';

      setImportProgress(
        isJsonFile
          ? '正在解析 JSON 心智圖結構⋯'
          : isHtmlFile
            ? '正在解析 HTML 階層結構⋯'
            : '正在讀取 PDF 檔案⋯',
      );
      const reportProgress = (status: string) => setImportProgress(status);

      try {
        if (isJsonFile) {
          const text = await file.text();
          const parsed = parseJsonToMindMap(text, file.name);
          return {
            mindMap: parsed.mindMap,
            source: 'local-json',
            notice: parsed.notice,
          };
        }

        if (isHtmlFile) {
          const text = await file.text();
          const parsed = parseHtmlToMindMap(text, file.name);
          return {
            mindMap: parsed.mindMap,
            source: 'local-html',
            notice: parsed.notice,
          };
        }

        if (file.size > MAX_PDF_UPLOAD_BYTES) {
          throw new Error(
            'PDF 檔案超過 150 MB 瀏覽器處理上限，建議拆分章節後再上傳進行 AI 解析。',
          );
        }

        const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
        reportProgress(`正在讀取 PDF（${sizeMb} MB）⋯`);
        const arrayBuffer = await file.arrayBuffer();

        const aiApiKey = (options?.aiApiKey || options?.geminiApiKey || '').trim();
        const aiApiBaseUrl = (options?.aiApiBaseUrl || '').trim();
        const aiModel = (options?.aiModel || '').trim();
        const serverUrl = options?.serverUrl ?? '';
        const backendOnline = Boolean(options?.backendOnline);
        const aiBackendConfigured = Boolean(options?.aiBackendConfigured);

        const buildLocalFallbackPayload = async (): Promise<{
          readonly extractedText: string;
          readonly pageImagesBase64: readonly string[];
          readonly numPages: number;
          readonly extractedPages: number;
        }> => {
          const extracted = await extractLocalPdfContent(arrayBuffer, reportProgress);
          const trimmedText = extracted.text.trim();
          const pageImagesBase64 =
            trimmedText.length < 120
              ? await renderPdfSamplePagesToJpeg(
                  arrayBuffer,
                  MAX_VISION_RENDER_PAGES,
                  reportProgress,
                )
              : [];
          return {
            extractedText: trimmedText,
            pageImagesBase64,
            numPages: extracted.numPages,
            extractedPages: extracted.extractedPages,
          };
        };

        // 1. Universal AI API Parsing (Gemini / Claude / OpenAI / OpenRouter / Custom OpenAI-compatible)
        if (aiApiKey || aiApiBaseUrl || aiBackendConfigured) {
          if (aiApiKey || aiApiBaseUrl) {
            const provider = detectAiProvider(aiApiKey, aiApiBaseUrl);

            // Tier A: Google Gemini
            if (provider === 'gemini') {
              const usesOfficialHost =
                !aiApiBaseUrl ||
                aiApiBaseUrl.toLowerCase().includes('generativelanguage.googleapis.com');

              // A1. Fast inline native multimodal (<= 14 MB raw)
              if (file.size <= GEMINI_INLINE_MAX_BYTES) {
                reportProgress('正在編碼並送交 Gemini 原生多模態解析⋯');
                const directRes = await callUniversalAiPdfDirect({
                  pdfBase64: arrayBufferToBase64(arrayBuffer),
                  filename: file.name,
                  apiKey: aiApiKey,
                  baseUrl: aiApiBaseUrl || undefined,
                  model: aiModel || undefined,
                  onProgress: reportProgress,
                });
                return {
                  mindMap: buildMindMapFromAiOutline(directRes.outline),
                  source: 'gemini-ai',
                  model: directRes.model,
                  notice: directRes.notice,
                };
              }

              // A2. Native Gemini Files API upload (14 MB – 50 MB raw, up to 1,000 pages)
              if (file.size <= GEMINI_FILES_API_MAX_BYTES && usesOfficialHost) {
                try {
                  const filesRes = await callUniversalAiPdfDirect({
                    pdfFile: file,
                    filename: file.name,
                    apiKey: aiApiKey,
                    baseUrl: aiApiBaseUrl || undefined,
                    model: aiModel || undefined,
                    onProgress: reportProgress,
                  });
                  return {
                    mindMap: buildMindMapFromAiOutline(filesRes.outline),
                    source: 'gemini-ai',
                    model: filesRes.model,
                    notice: filesRes.notice,
                  };
                } catch (filesErr) {
                  const msg = filesErr instanceof Error ? filesErr.message : '';
                  const isAuthError =
                    msg.includes('API key not valid') ||
                    msg.includes('HTTP 401') ||
                    msg.includes('HTTP 403');
                  if (isAuthError) {
                    throw filesErr;
                  }
                  // Seamless fallback to local extraction / vision snapshots when Files API is blocked or exceeds 1,000 pages
                  reportProgress('Files API 無法直傳，自動改以本機智慧擷取送交 Gemini⋯');
                }
              }

              // A3. Large PDF (> 50 MB or custom proxy or Files API fallback): local full-text / vision-pages -> Gemini
              const payload = await buildLocalFallbackPayload();
              const largeRes = await callUniversalAiPdfDirect({
                extractedText: payload.extractedText,
                pageImagesBase64: payload.pageImagesBase64,
                filename: file.name,
                apiKey: aiApiKey,
                baseUrl: aiApiBaseUrl || undefined,
                model: aiModel || undefined,
                onProgress: reportProgress,
              });
              const pageNote =
                payload.numPages > 0 && largeRes.parseMode === 'text-extract'
                  ? ` · 擷取 ${payload.extractedPages}/${payload.numPages} 頁`
                  : '';
              return {
                mindMap: buildMindMapFromAiOutline(largeRes.outline),
                source: 'gemini-ai',
                model: largeRes.model,
                notice: `${largeRes.notice || `AI 解析完成（${largeRes.model}）`}${pageNote}`,
              };
            }

            // Tier B: Anthropic Claude
            if (provider === 'anthropic') {
              if (file.size <= CLAUDE_INLINE_MAX_BYTES) {
                reportProgress('正在編碼並送交 Claude 原生 PDF 解析⋯');
                const directRes = await callUniversalAiPdfDirect({
                  pdfBase64: arrayBufferToBase64(arrayBuffer),
                  filename: file.name,
                  apiKey: aiApiKey,
                  baseUrl: aiApiBaseUrl || undefined,
                  model: aiModel || undefined,
                  onProgress: reportProgress,
                });
                return {
                  mindMap: buildMindMapFromAiOutline(directRes.outline),
                  source: 'gemini-ai',
                  model: directRes.model,
                  notice: directRes.notice,
                };
              }

              // > 22 MB: local full-text / scanned vision pages -> Claude
              const payload = await buildLocalFallbackPayload();
              const largeRes = await callUniversalAiPdfDirect({
                extractedText: payload.extractedText,
                pageImagesBase64: payload.pageImagesBase64,
                filename: file.name,
                apiKey: aiApiKey,
                baseUrl: aiApiBaseUrl || undefined,
                model: aiModel || undefined,
                onProgress: reportProgress,
              });
              const pageNote =
                payload.numPages > 0 && largeRes.parseMode === 'text-extract'
                  ? ` · 擷取 ${payload.extractedPages}/${payload.numPages} 頁`
                  : '';
              return {
                mindMap: buildMindMapFromAiOutline(largeRes.outline),
                source: 'gemini-ai',
                model: largeRes.model,
                notice: `${largeRes.notice || `AI 解析完成（${largeRes.model}）`}${pageNote}`,
              };
            }

            // Tier C: OpenAI / OpenRouter / DeepSeek / Groq / Custom OpenAI-compatible (any size up to 150 MB)
            const payload = await buildLocalFallbackPayload();
            const directRes = await callUniversalAiPdfDirect({
              extractedText: payload.extractedText,
              pageImagesBase64: payload.pageImagesBase64,
              filename: file.name,
              apiKey: aiApiKey,
              baseUrl: aiApiBaseUrl || undefined,
              model: aiModel || undefined,
              onProgress: reportProgress,
            });
            const pageNote =
              payload.numPages > 0 && directRes.parseMode === 'text-extract'
                ? ` · 擷取 ${payload.extractedPages}/${payload.numPages} 頁`
                : '';
            return {
              mindMap: buildMindMapFromAiOutline(directRes.outline),
              source: 'gemini-ai',
              model: directRes.model,
              notice: `${directRes.notice || `AI 解析完成（${directRes.model}）`}${pageNote}`,
            };
          }

          if (backendOnline && aiBackendConfigured && file.size <= GEMINI_INLINE_MAX_BYTES) {
            reportProgress('正在透過後端 AI 服務解析 PDF⋯');
            const pdfBase64 = arrayBufferToBase64(arrayBuffer);
            const aiRes = await backendParsePdfWithAi(serverUrl, pdfBase64, file.name);
            return {
              mindMap: buildMindMapFromAiOutline(aiRes.outline),
              source: 'gemini-ai',
              model: aiRes.model,
            };
          }
        }

        // 2. Local pdfjs-dist Text Extraction Fallback (when no AI API Key is configured yet)
        const extracted = await extractLocalPdfContent(arrayBuffer, reportProgress);

        return {
          mindMap: synthesizeMindMapFromText(extracted.text, file.name),
          source: 'local-pdfjs',
          notice:
            extracted.numPages > 0
              ? `本機 PDF 文字結構解析（${extracted.extractedPages}/${extracted.numPages} 頁，設定 AI API 可升級 AI 智慧生成）`
              : '本機 PDF 文字結構解析（設定任意 AI API Key 即可升級 AI 智慧生成）',
        };
      } finally {
        setIsImporting(false);
        setImportProgress('');
      }
    },
    [],
  );

  const importSampleTextToMindMap = useCallback(
    async (rawText: string, title: string): Promise<PdfImportOutcome> => {
      setIsImporting(true);
      try {
        await new Promise((resolve) => window.setTimeout(resolve, 350));
        return {
          mindMap: synthesizeMindMapFromText(rawText, title),
          source: 'sample',
        };
      } finally {
        setIsImporting(false);
      }
    },
    [],
  );

  return {
    isExporting,
    isImporting,
    importProgress,
    exportMindMapToPdf,
    importPdfFileToMindMap,
    importSampleTextToMindMap,
  };
}
