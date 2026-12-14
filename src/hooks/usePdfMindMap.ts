import { useCallback, useState } from 'react';
import { jsPDF } from 'jspdf';
import type { MindMapRelation, SubjectMindMap } from '../types';
import {
  backendParsePdfWithAi,
  callUniversalAiPdfDirect,
  detectAiProvider,
  type AiPdfOutline,
} from '../services/collabClient';
import {
  getBranchBezierPath,
  getRelationCurveGeometry,
  layoutOutlineToMindMap,
  type OutlineSection,
} from './useMindMapLayout';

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
  readonly source: 'gemini-ai' | 'local-pdfjs' | 'sample';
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

export function usePdfMindMap() {
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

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
          minX = Math.min(minX, n.x - 160);
          maxX = Math.max(maxX, n.x + 160);
          minY = Math.min(minY, n.y - 80);
          maxY = Math.max(maxY, n.y + 80);
        });

        mindMap.images.forEach((img) => {
          minX = Math.min(minX, img.x - 40);
          maxX = Math.max(maxX, img.x + img.width + 40);
          minY = Math.min(minY, img.y - 40);
          maxY = Math.max(maxY, img.y + img.height + 60);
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

        const kaitiCanvasStack =
          '"LXGW WenKai TC", LXGWWenKaiTCEmbedded, "Kaiti TC", "STKaitiTC-Regular", "BiauKaiTC", "BiauKai", "DFKai-SB", "STKaiti", "Songti TC", "Hiragino Mincho ProN", serif';

        ctx.fillStyle = '#1E1D1B';
        ctx.font = `bold 34px ${kaitiCanvasStack}`;
        ctx.fillText(`偷卷不揪 · ${groupName} — ${subjectName}`, 64, 86);
        ctx.fillStyle = '#8F8B82';
        ctx.font = '20px "Noto Sans TC", "PingFang TC", -apple-system, sans-serif';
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

        mindMap.strokes
          .filter((s) => s.tool === 'highlighter')
          .forEach((stroke) => {
            if (stroke.points.length < 2) return;
            ctx.save();
            ctx.beginPath();
            ctx.strokeStyle = stroke.color;
            ctx.lineWidth = stroke.size;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
            stroke.points.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
            ctx.stroke();
            ctx.restore();
          });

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
            ctx.font = `14px ${kaitiCanvasStack}`;
            ctx.textAlign = 'center';
            ctx.fillText(item.caption, item.x + item.width / 2, item.y + item.height + 20);
          }
          ctx.restore();
        }

        const nodeMap = new Map(mindMap.nodes.map((n) => [n.id, n]));
        mindMap.nodes.forEach((node) => {
          if (!node.parentId) return;
          const parent = nodeMap.get(node.parentId);
          if (!parent) return;
          const pathStr = getBranchBezierPath(parent, node);
          const p2d = new Path2D(pathStr);
          ctx.save();
          ctx.strokeStyle = 'rgba(92, 72, 39, 0.55)';
          ctx.lineWidth = 2.4;
          ctx.stroke(p2d);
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
            ctx.fillStyle = rel.color || '#B33A2B';
            ctx.font = `15px ${kaitiCanvasStack}`;
            ctx.textAlign = 'center';
            ctx.fillText(rel.label, geom.labelX, geom.labelY);
          }
          ctx.restore();
        });

        mindMap.nodes.forEach((node) => {
          const fontSize = node.fontSize || 18;
          ctx.save();
          ctx.font = `${node.isRoot ? 'bold ' : ''}${fontSize}px ${kaitiCanvasStack}`;
          const textMetrics = ctx.measureText(node.text || '請輸入文本');
          const boxW = Math.max(124, textMetrics.width + 44);
          const boxH = Math.max(46, fontSize + 28);

          ctx.fillStyle = node.isRoot ? '#F2EBDC' : '#FFFDF9';
          ctx.strokeStyle = node.isRoot ? '#D4A23A' : 'rgba(142, 115, 66, 0.48)';
          ctx.lineWidth = node.isRoot ? 2.5 : 1.5;
          drawRoundedRect(ctx, node.x - boxW / 2, node.y - boxH / 2, boxW, boxH, 12);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = node.textColor || '#1E1D1B';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(node.text || '請輸入文本', node.x, node.y + 1);
          ctx.restore();
        });

        mindMap.strokes
          .filter((s) => s.tool === 'brush')
          .forEach((stroke) => {
            if (stroke.points.length < 2) return;
            ctx.save();
            ctx.beginPath();
            ctx.strokeStyle = stroke.color;
            ctx.lineWidth = stroke.size;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
            stroke.points.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
            ctx.stroke();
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
        const filename = `偷卷不揪_${subjectName}_心智圖.pdf`;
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
      try {
        const arrayBuffer = await file.arrayBuffer();
        const aiApiKey = (options?.aiApiKey || options?.geminiApiKey || '').trim();
        const aiApiBaseUrl = (options?.aiApiBaseUrl || '').trim();
        const aiModel = (options?.aiModel || '').trim();
        const serverUrl = options?.serverUrl ?? '';
        const backendOnline = Boolean(options?.backendOnline);
        const aiBackendConfigured = Boolean(options?.aiBackendConfigured);

        const extractLocalPdfText = async (): Promise<string> => {
          try {
            const pdfjs = await import('pdfjs-dist');
            if (pdfjs.GlobalWorkerOptions) {
              pdfjs.GlobalWorkerOptions.workerSrc = '';
            }
            const loadingTask = pdfjs.getDocument({
              data: new Uint8Array(arrayBuffer),
              useWorkerFetch: false,
              isEvalSupported: false,
            });
            const pdfDoc = await loadingTask.promise;
            const pageLimit = Math.min(pdfDoc.numPages, 15);
            const pageTexts: string[] = [];
            for (let pageNo = 1; pageNo <= pageLimit; pageNo += 1) {
              const page = await pdfDoc.getPage(pageNo);
              const content = await page.getTextContent();
              const lineStr = content.items
                .map((item) => ('str' in item ? item.str : ''))
                .join(' ');
              pageTexts.push(lineStr);
            }
            return pageTexts.join('\n');
          } catch {
            return fallbackExtractTextFromPdfBytes(arrayBuffer);
          }
        };

        // 1. Universal AI API Parsing (Gemini / Claude / OpenAI / OpenRouter / Custom OpenAI-compatible)
        if (aiApiKey || aiApiBaseUrl || aiBackendConfigured) {
          if (file.size > 15 * 1024 * 1024) {
            throw new Error('PDF 檔案超過 15MB 上限，請壓縮後再上傳進行 AI 解析。');
          }

          if (aiApiKey || aiApiBaseUrl) {
            const provider = detectAiProvider(aiApiKey, aiApiBaseUrl);
            const pdfBase64 =
              provider === 'gemini' || provider === 'anthropic'
                ? arrayBufferToBase64(arrayBuffer)
                : '';
            const extractedText =
              provider === 'openai-compatible' ? await extractLocalPdfText() : undefined;

            const directRes = await callUniversalAiPdfDirect({
              pdfBase64,
              extractedText,
              filename: file.name,
              apiKey: aiApiKey,
              baseUrl: aiApiBaseUrl || undefined,
              model: aiModel || undefined,
            });
            return {
              mindMap: buildMindMapFromAiOutline(directRes.outline),
              source: 'gemini-ai',
              model: directRes.model,
            };
          }

          if (backendOnline && aiBackendConfigured) {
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
        const extractedText = await extractLocalPdfText();

        return {
          mindMap: synthesizeMindMapFromText(extractedText, file.name),
          source: 'local-pdfjs',
          notice: '本機 PDF 文字結構解析（設定任意 AI API Key 即可升級 AI 智慧生成）',
        };
      } finally {
        setIsImporting(false);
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
    exportMindMapToPdf,
    importPdfFileToMindMap,
    importSampleTextToMindMap,
  };
}
