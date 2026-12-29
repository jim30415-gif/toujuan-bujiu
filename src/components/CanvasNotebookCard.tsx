import React, { useRef, useState } from 'react';
import { GripHorizontal, Minus, Plus, Trash2 } from 'lucide-react';
import type { CanvasNoteBlock, NotebookPaperStyle } from '../types';

export interface CanvasNotebookCardProps {
  readonly note: CanvasNoteBlock;
  readonly zoom: number;
  readonly isSelected: boolean;
  readonly interactive: boolean;
  readonly onSelect: (id: string) => void;
  readonly onMoveStart: () => void;
  readonly onMove: (id: string, nextX: number, nextY: number) => void;
  readonly onMoveEnd: (moved: boolean) => void;
  readonly onResizeStart: () => void;
  readonly onResize: (id: string, nextWidth: number, nextHeight: number) => void;
  readonly onResizeEnd: (resized: boolean) => void;
  readonly onUpdate: (
    id: string,
    patch: Partial<
      Pick<
        CanvasNoteBlock,
        'title' | 'content' | 'cueContent' | 'summaryContent' | 'paperStyle' | 'fontSize' | 'paperColor'
      >
    >,
    transient?: boolean,
  ) => void;
  readonly onDelete: (id: string) => void;
}

const MIN_WIDTH = 300;
const MAX_WIDTH = 960;
const MIN_HEIGHT = 240;
const MAX_HEIGHT = 1280;

export const NOTEBOOK_PAPER_PRESETS: readonly {
  readonly id: NotebookPaperStyle;
  readonly label: string;
  readonly shortLabel: string;
  readonly desc: string;
}[] = [
  { id: 'lined', label: '橫線筆記本', shortLabel: '橫線', desc: '標準書寫橫線，適合上課重點與長文整理' },
  { id: 'cornell', label: '康乃爾筆記', shortLabel: '康乃爾', desc: '左側關鍵詞＋右側主筆記＋底部摘要三欄' },
  { id: 'grid', label: '方格筆記紙', shortLabel: '方格', desc: '細方格對齊，適合條列推導與搭配手寫繪圖' },
  { id: 'dot', label: '點陣筆記紙', shortLabel: '點陣', desc: '清爽子彈筆記點陣格，版面自由不受限' },
  { id: 'blank', label: '空白自由紙', shortLabel: '空白', desc: '純淨紙面，無格線自由打字與貼註' },
];

const PAPER_TINTS: readonly {
  readonly id: string;
  readonly label: string;
  readonly hex: string;
}[] = [
  { id: 'cream', label: '宣紙米白', hex: '#FBF8F1' },
  { id: 'pure', label: '純白紙面', hex: '#FFFFFF' },
  { id: 'sage', label: '淡青護眼', hex: '#F2F7F3' },
  { id: 'sky', label: '淡藍筆記', hex: '#F2F6FB' },
  { id: 'butter', label: '暖黃便箋', hex: '#FCF7E3' },
];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function buildPaperBackgroundStyle(
  paperStyle: NotebookPaperStyle,
  lineHeightPx: number,
  paperHex: string,
): React.CSSProperties {
  const base: React.CSSProperties = {
    backgroundColor: paperHex,
  };
  if (paperStyle === 'lined' || paperStyle === 'cornell') {
    return {
      ...base,
      backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent ${lineHeightPx - 1}px, rgba(148, 138, 118, 0.24) ${lineHeightPx - 1}px, rgba(148, 138, 118, 0.24) ${lineHeightPx}px)`,
      backgroundPosition: '0 8px',
    };
  }
  if (paperStyle === 'grid') {
    return {
      ...base,
      backgroundImage:
        'linear-gradient(to right, rgba(148, 138, 118, 0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 138, 118, 0.18) 1px, transparent 1px)',
      backgroundSize: '24px 24px',
    };
  }
  if (paperStyle === 'dot') {
    return {
      ...base,
      backgroundImage: 'radial-gradient(circle, rgba(132, 124, 108, 0.34) 1.25px, transparent 1.25px)',
      backgroundSize: '22px 22px',
    };
  }
  return base;
}

export const CanvasNotebookCard: React.FC<CanvasNotebookCardProps> = ({
  note,
  zoom,
  isSelected,
  interactive,
  onSelect,
  onMoveStart,
  onMove,
  onMoveEnd,
  onResizeStart,
  onResize,
  onResizeEnd,
  onUpdate,
  onDelete,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);

  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const resizeRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originW: number;
    originH: number;
    resized: boolean;
  } | null>(null);

  const fontSize = clamp(note.fontSize ?? 17, 13, 28);
  const lineHeightPx = Math.round(fontSize * 1.75);
  const paperHex = note.paperColor || PAPER_TINTS[0].hex;
  const paperBgStyle = buildPaperBackgroundStyle(note.paperStyle, lineHeightPx, paperHex);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || !e.isPrimary) return;
    if ((e.target as HTMLElement)?.closest('button, input, textarea')) return;
    e.stopPropagation();
    onSelect(note.id);
    onMoveStart();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore capture failure on touch Safari
    }
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: note.x,
      originY: note.y,
      moved: false,
    };
    setIsDragging(true);
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dxScreen = e.clientX - drag.startClientX;
    const dyScreen = e.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dxScreen, dyScreen) > 3) {
      drag.moved = true;
    }
    if (drag.moved) {
      onMove(
        note.id,
        Math.round(drag.originX + dxScreen / zoom),
        Math.round(drag.originY + dyScreen / zoom),
      );
    }
  };

  const handleHeaderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    const moved = drag.moved;
    dragRef.current = null;
    setIsDragging(false);
    onMoveEnd(moved);
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!interactive || !e.isPrimary) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect(note.id);
    onResizeStart();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    resizeRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originW: note.width,
      originH: note.height,
      resized: false,
    };
    setIsResizing(true);
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const r = resizeRef.current;
    if (!r || r.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const nextW = clamp(Math.round(r.originW + (e.clientX - r.startClientX) / zoom), MIN_WIDTH, MAX_WIDTH);
    const nextH = clamp(Math.round(r.originH + (e.clientY - r.startClientY) / zoom), MIN_HEIGHT, MAX_HEIGHT);
    if (!r.resized && (Math.abs(nextW - r.originW) > 2 || Math.abs(nextH - r.originH) > 2)) {
      r.resized = true;
    }
    if (r.resized) {
      onResize(note.id, nextW, nextH);
    }
  };

  const handleResizePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const r = resizeRef.current;
    if (!r || r.pointerId !== e.pointerId) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    const resized = r.resized;
    resizeRef.current = null;
    setIsResizing(false);
    onResizeEnd(resized);
  };

  const stopCanvasPointer = (e: React.PointerEvent) => {
    if (!interactive) return;
    e.stopPropagation();
    if (!isSelected) onSelect(note.id);
  };

  const stopKeyDownPropagation = (e: React.KeyboardEvent) => {
    // Allow Enter, Backspace, Delete, arrows, and Cmd/Ctrl+A/C/V inside notebook freely without hijacking mind-map hotkeys
    e.stopPropagation();
  };

  return (
    <div
      data-notebook-id={note.id}
      data-notebook-style={note.paperStyle}
      style={{
        left: note.x - note.width * 0.5,
        top: note.y - note.height * 0.5,
        width: note.width,
        height: note.height,
        backgroundColor: paperHex,
      }}
      onPointerDown={stopCanvasPointer}
      className={`absolute flex flex-col rounded-2xl border shadow-nodes-card overflow-hidden transition-shadow duration-150 ${
        interactive ? 'pointer-events-auto' : 'pointer-events-none'
      } ${
        isSelected
          ? 'z-[24] border-rootStroke ring-2 ring-rootStroke/35'
          : 'z-[16] border-line/90 dark:border-night-border'
      } ${isDragging ? 'shadow-nodes-modal' : ''}`}
    >
      {/* Top Notebook Spine & Drag Handle Header */}
      <div
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={handleHeaderPointerUp}
        style={{ touchAction: 'none' }}
        className={`shrink-0 flex items-center gap-2 px-3 py-2 border-b border-line/70 bg-paper/75 backdrop-blur-sm select-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <GripHorizontal className="w-4 h-4 text-muted shrink-0" />
        <input
          type="text"
          value={note.title}
          placeholder="輸入筆記本標題⋯"
          aria-label="筆記本標題"
          onFocus={() => onSelect(note.id)}
          onChange={(e) => onUpdate(note.id, { title: e.target.value }, true)}
          onBlur={(e) => onUpdate(note.id, { title: e.target.value.trim() || '自由筆記本' }, false)}
          onKeyDown={stopKeyDownPropagation}
          onPointerDown={(e) => {
            if (!interactive) return;
            e.stopPropagation();
            onSelect(note.id);
          }}
          className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-ink placeholder:text-muted-soft outline-none truncate"
        />

        {/* Compact Quick Controls when selected */}
        {interactive && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onUpdate(note.id, { fontSize: clamp(fontSize - 2, 13, 28) }, false);
              }}
              title="縮小筆記字體"
              aria-label="縮小筆記字體"
              className="w-6 h-6 rounded-md inline-flex items-center justify-center text-muted hover:text-ink hover:bg-surface/80 transition-colors"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="text-[11px] font-mono tabular-nums text-muted w-5 text-center">
              {fontSize}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onUpdate(note.id, { fontSize: clamp(fontSize + 2, 13, 28) }, false);
              }}
              title="放大筆記字體"
              aria-label="放大筆記字體"
              className="w-6 h-6 rounded-md inline-flex items-center justify-center text-muted hover:text-ink hover:bg-surface/80 transition-colors"
            >
              <Plus className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(note.id);
              }}
              title="刪除此筆記本"
              aria-label="刪除此筆記本"
              className="w-6 h-6 rounded-md inline-flex items-center justify-center text-muted hover:text-danger hover:bg-danger/10 transition-colors ml-0.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Template & Paper Tint Mini-Bar when selected */}
      {interactive && isSelected && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b border-line/60 bg-surface/80 text-[11px]"
        >
          <div className="flex items-center gap-1">
            {NOTEBOOK_PAPER_PRESETS.map((preset) => {
              const active = note.paperStyle === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onUpdate(note.id, { paperStyle: preset.id }, false)}
                  className={`px-2 py-0.5 rounded-full font-medium transition-colors ${
                    active
                      ? 'bg-ink text-surface'
                      : 'text-muted hover:text-ink hover:bg-paper'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5">
            {PAPER_TINTS.map((tint) => {
              const active = paperHex.toUpperCase() === tint.hex;
              return (
                <button
                  key={tint.id}
                  type="button"
                  title={tint.label}
                  aria-label={tint.label}
                  onClick={() => onUpdate(note.id, { paperColor: tint.hex }, false)}
                  style={{ backgroundColor: tint.hex }}
                  className={`w-4 h-4 rounded-full border transition-transform ${
                    active ? 'border-ink scale-110 ring-1 ring-ink/30' : 'border-line hover:scale-105'
                  }`}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Main Free-Typing Paper Body */}
      {note.paperStyle === 'cornell' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 flex divide-x divide-danger/30">
            {/* Left Cue / Keyword Column (32%) */}
            <div className="w-[32%] min-w-[96px] flex flex-col" style={paperBgStyle}>
              <div className="px-2.5 pt-1.5 pb-0.5 text-[10.5px] font-semibold tracking-wider text-muted select-none">
                關鍵詞／提問
              </div>
              <textarea
                value={note.cueContent ?? ''}
                placeholder="重點名詞、法條、提問⋯"
                aria-label="康乃爾關鍵詞欄"
                onFocus={() => onSelect(note.id)}
                onChange={(e) => onUpdate(note.id, { cueContent: e.target.value }, true)}
                onBlur={(e) => onUpdate(note.id, { cueContent: e.target.value }, false)}
                onKeyDown={stopKeyDownPropagation}
                onPointerDown={(e) => {
                  if (!interactive) return;
                  e.stopPropagation();
                  onSelect(note.id);
                }}
                style={{
                  fontSize: `${Math.max(13, fontSize - 2)}px`,
                  lineHeight: `${lineHeightPx}px`,
                }}
                className="flex-1 w-full resize-none bg-transparent px-2.5 py-1 text-ink placeholder:text-muted-soft/80 outline-none select-text overflow-y-auto nodes-custom-scroll"
              />
            </div>

            {/* Right Main Notes Column (68%) */}
            <div className="flex-1 min-w-0 flex flex-col" style={paperBgStyle}>
              <div className="px-3 pt-1.5 pb-0.5 text-[10.5px] font-semibold tracking-wider text-muted select-none">
                主筆記內容（Enter 直接換行）
              </div>
              <textarea
                value={note.content}
                placeholder="自由輸入課堂筆記、條列整理或大段文字⋯"
                aria-label="康乃爾主筆記欄"
                onFocus={() => onSelect(note.id)}
                onChange={(e) => onUpdate(note.id, { content: e.target.value }, true)}
                onBlur={(e) => onUpdate(note.id, { content: e.target.value }, false)}
                onKeyDown={stopKeyDownPropagation}
                onPointerDown={(e) => {
                  if (!interactive) return;
                  e.stopPropagation();
                  onSelect(note.id);
                }}
                style={{
                  fontSize: `${fontSize}px`,
                  lineHeight: `${lineHeightPx}px`,
                }}
                className="flex-1 w-full resize-none bg-transparent px-3 py-1 text-ink placeholder:text-muted-soft/80 outline-none select-text overflow-y-auto nodes-custom-scroll"
              />
            </div>
          </div>

          {/* Bottom Summary Band */}
          <div
            className="h-[24%] min-h-[72px] shrink-0 border-t-2 border-danger/30 flex flex-col"
            style={paperBgStyle}
          >
            <div className="px-3 pt-1 text-[10.5px] font-semibold tracking-wider text-muted select-none">
              總結／複習摘要
            </div>
            <textarea
              value={note.summaryContent ?? ''}
              placeholder="用一兩句話歸納本頁核心結論⋯"
              aria-label="康乃爾摘要欄"
              onFocus={() => onSelect(note.id)}
              onChange={(e) => onUpdate(note.id, { summaryContent: e.target.value }, true)}
              onBlur={(e) => onUpdate(note.id, { summaryContent: e.target.value }, false)}
              onKeyDown={stopKeyDownPropagation}
              onPointerDown={(e) => {
                if (!interactive) return;
                e.stopPropagation();
                onSelect(note.id);
              }}
              style={{
                fontSize: `${Math.max(13, fontSize - 1)}px`,
                lineHeight: `${Math.round(Math.max(13, fontSize - 1) * 1.65)}px`,
              }}
              className="flex-1 w-full resize-none bg-transparent px-3 py-0.5 text-ink placeholder:text-muted-soft/80 outline-none select-text overflow-y-auto nodes-custom-scroll"
            />
          </div>
        </div>
      ) : (
        <div
          className="relative flex-1 min-h-0 flex"
          style={paperBgStyle}
        >
          {/* Classic Left Red Margin Line for Lined Paper */}
          {note.paperStyle === 'lined' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 left-8 w-px bg-danger/25"
            />
          )}
          <textarea
            value={note.content}
            placeholder="點擊直接自由打字（按 Enter 正常換行，不受心智圖節點拘束；也可直接用畫筆／螢光筆在上方劃記）⋯"
            aria-label="筆記本內文"
            onFocus={() => onSelect(note.id)}
            onChange={(e) => onUpdate(note.id, { content: e.target.value }, true)}
            onBlur={(e) => onUpdate(note.id, { content: e.target.value }, false)}
            onKeyDown={stopKeyDownPropagation}
            onPointerDown={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onSelect(note.id);
            }}
            style={{
              fontSize: `${fontSize}px`,
              lineHeight: `${lineHeightPx}px`,
            }}
            className={`flex-1 w-full h-full resize-none bg-transparent py-2 pr-4 text-ink placeholder:text-muted-soft/80 outline-none select-text overflow-y-auto nodes-custom-scroll ${
              note.paperStyle === 'lined' ? 'pl-11' : 'pl-4'
            }`}
          />
        </div>
      )}

      {/* Bottom-Right Resize Handle */}
      {interactive && (
        <button
          type="button"
          aria-label="調整筆記本大小"
          title="拖曳調整筆記本大小"
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          onPointerCancel={handleResizePointerUp}
          style={{ touchAction: 'none' }}
          className={`absolute bottom-1 right-1 w-6 h-6 rounded-md flex items-end justify-end p-1 text-muted hover:text-ink cursor-nwse-resize transition-opacity ${
            isSelected || isResizing ? 'opacity-90' : 'opacity-40 hover:opacity-85'
          }`}
        >
          <span className="w-2.5 h-2.5 border-r-2 border-b-2 border-current rounded-br-[2px]" />
        </button>
      )}
    </div>
  );
};

export default CanvasNotebookCard;
