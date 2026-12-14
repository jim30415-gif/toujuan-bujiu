import React, { useEffect, useRef, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import type { CanvasImageItem } from '../types';

export interface CanvasImageFrameProps {
  readonly item: CanvasImageItem;
  readonly zoom: number;
  readonly isSelected: boolean;
  readonly interactive: boolean;
  readonly isConnectMode?: boolean;
  readonly isConnectSource?: boolean;
  readonly onSelect: (id: string) => void;
  readonly onConnectClick?: (id: string) => void;
  readonly onMoveStart: () => void;
  readonly onMove: (id: string, nextX: number, nextY: number) => void;
  readonly onMoveEnd: (moved: boolean) => void;
  readonly onResizeStart: () => void;
  readonly onResize: (id: string, nextWidth: number, nextHeight: number) => void;
  readonly onResizeEnd: (resized: boolean) => void;
  readonly onCanvasPanStart: (startClientX: number, startClientY: number) => void;
  readonly onCanvasPanMove: (clientX: number, clientY: number) => void;
  readonly onCanvasPanEnd: () => void;
  readonly onUpdateCaption: (id: string, nextCaption: string) => void;
  readonly onDelete: (id: string) => void;
}

type FramePointerMode = 'pending-select-or-pan' | 'panning-canvas' | 'selected-drag';

const MIN_WIDTH = 120;
const MAX_WIDTH = 720;
const MIN_HEIGHT = 90;
const MAX_HEIGHT = 560;
const QUICK_SCALE_UP = 1.15;
const QUICK_SCALE_DOWN = 0.85;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function computeAspectClampedSize(
  originW: number,
  originH: number,
  targetScale: number,
): { readonly width: number; readonly height: number } {
  const safeW = Math.max(1, originW);
  const safeH = Math.max(1, originH);
  const minScale = Math.max(MIN_WIDTH / safeW, MIN_HEIGHT / safeH);
  const maxScale = Math.min(MAX_WIDTH / safeW, MAX_HEIGHT / safeH);

  if (minScale <= maxScale) {
    const clampedScale = clamp(targetScale, minScale, maxScale);
    return {
      width: clamp(Math.round(safeW * clampedScale), MIN_WIDTH, MAX_WIDTH),
      height: clamp(Math.round(safeH * clampedScale), MIN_HEIGHT, MAX_HEIGHT),
    };
  }

  return {
    width: clamp(Math.round(safeW * targetScale), MIN_WIDTH, MAX_WIDTH),
    height: clamp(Math.round(safeH * targetScale), MIN_HEIGHT, MAX_HEIGHT),
  };
}

export const CanvasImageFrame: React.FC<CanvasImageFrameProps> = ({
  item,
  zoom,
  isSelected,
  interactive,
  isConnectMode = false,
  isConnectSource = false,
  onSelect,
  onConnectClick,
  onMoveStart,
  onMove,
  onMoveEnd,
  onResizeStart,
  onResize,
  onResizeEnd,
  onCanvasPanStart,
  onCanvasPanMove,
  onCanvasPanEnd,
  onUpdateCaption,
  onDelete,
}) => {
  const [isEditingCaption, setIsEditingCaption] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(item.caption);
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isPanningFromFrame, setIsPanningFromFrame] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const captionInputRef = useRef<HTMLInputElement | null>(null);

  const dragRef = useRef<{
    mode: FramePointerMode;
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

  useEffect(() => {
    if (!isEditingCaption) {
      setCaptionDraft(item.caption);
      return;
    }
    const frameId = window.requestAnimationFrame(() => {
      captionInputRef.current?.focus();
      captionInputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [isEditingCaption, item.caption]);

  useEffect(() => {
    if (!interactive) {
      setIsHovered(false);
    }
  }, [interactive]);

  const handleFramePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!interactive || isEditingCaption) return;
    if (!e.isPrimary) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.stopPropagation();

    if (isConnectMode) {
      onConnectClick?.(item.id);
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      mode: isSelected ? 'selected-drag' : 'pending-select-or-pan',
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: item.x,
      originY: item.y,
      moved: false,
    };
  };

  const handleFramePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    const dist = Math.hypot(dx, dy);

    if (drag.mode === 'pending-select-or-pan') {
      if (dist > 5) {
        drag.mode = 'panning-canvas';
        drag.moved = true;
        setIsPanningFromFrame(true);
        onCanvasPanStart(drag.startClientX, drag.startClientY);
        onCanvasPanMove(e.clientX, e.clientY);
      }
      return;
    }

    if (drag.mode === 'panning-canvas') {
      onCanvasPanMove(e.clientX, e.clientY);
      return;
    }

    if (!drag.moved && dist > 4) {
      drag.moved = true;
      setIsDragging(true);
      onMoveStart();
    }

    if (drag.moved) {
      onMove(item.id, Math.round(drag.originX + dx / zoom), Math.round(drag.originY + dy / zoom));
    }
  };

  const handleFramePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (drag.mode === 'panning-canvas') {
      setIsPanningFromFrame(false);
      onCanvasPanEnd();
      return;
    }

    if (drag.mode === 'pending-select-or-pan') {
      if (e.type === 'pointerup') {
        onSelect(item.id);
      }
      return;
    }

    if (drag.moved) {
      setIsDragging(false);
      onMoveEnd(true);
    }
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!interactive) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    onSelect(item.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originW: item.width,
      originH: item.height,
      resized: false,
    };
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const res = resizeRef.current;
    if (!res || res.pointerId !== e.pointerId) return;

    const dx = (e.clientX - res.startClientX) / zoom;
    const dy = (e.clientY - res.startClientY) / zoom;
    if (!res.resized && Math.hypot(dx, dy) > 2) {
      res.resized = true;
      setIsResizing(true);
      onResizeStart();
    }

    if (res.resized) {
      if (e.shiftKey) {
        const nextW = clamp(Math.round(res.originW + dx), MIN_WIDTH, MAX_WIDTH);
        const nextH = clamp(Math.round(res.originH + dy), MIN_HEIGHT, MAX_HEIGHT);
        onResize(item.id, nextW, nextH);
      } else {
        const diagSq = Math.max(1, res.originW * res.originW + res.originH * res.originH);
        const deltaScale = (dx * res.originW + dy * res.originH) / diagSq;
        const next = computeAspectClampedSize(res.originW, res.originH, 1 + deltaScale);
        onResize(item.id, next.width, next.height);
      }
    }
  };

  const handleResizePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const res = resizeRef.current;
    if (!res || res.pointerId !== e.pointerId) return;

    resizeRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (res.resized) {
      setIsResizing(false);
      onResizeEnd(true);
    }
  };

  const handleQuickScale = (factor: number) => {
    if (!interactive) return;
    onSelect(item.id);
    const next = computeAspectClampedSize(item.width, item.height, factor);
    if (next.width === item.width && next.height === item.height) return;
    onResizeStart();
    onResize(item.id, next.width, next.height);
    onResizeEnd(true);
  };

  const commitCaption = () => {
    onUpdateCaption(item.id, captionDraft.trim());
    setIsEditingCaption(false);
  };

  const controlsVisible = !isConnectMode && (isSelected || isHovered || isResizing);
  const canScaleDown = item.width > MIN_WIDTH && item.height > MIN_HEIGHT;
  const canScaleUp = item.width < MAX_WIDTH && item.height < MAX_HEIGHT;

  const frameCursorClass = !interactive
    ? 'pointer-events-none'
    : isConnectMode
      ? 'pointer-events-auto cursor-crosshair'
      : isDragging || isPanningFromFrame
        ? 'pointer-events-auto cursor-grabbing'
        : isSelected
          ? 'pointer-events-auto cursor-move'
          : 'pointer-events-auto cursor-pointer';

  return (
    <div
      style={{
        transform: `translate3d(${item.x}px, ${item.y}px, 0)`,
      }}
      onPointerEnter={() => {
        if (interactive) setIsHovered(true);
      }}
      onPointerLeave={() => {
        if (!isResizing) setIsHovered(false);
      }}
      className={`group absolute left-0 top-0 p-4 -m-4 select-none pointer-events-none ${
        isDragging || isResizing
          ? 'z-[28]'
          : isConnectSource
            ? 'z-[24]'
            : isHovered
              ? 'z-[22]'
              : isSelected
                ? 'z-[18]'
                : 'z-[9]'
      }`}
    >
      {/* Seamless hover bridge covering the painting frame, top-right pill, and corner resize grip */}
      {interactive && !isConnectMode && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 rounded-2xl ${
            isHovered || isResizing
              ? 'pointer-events-auto'
              : 'pointer-events-none group-hover:pointer-events-auto'
          }`}
        />
      )}

      <figure
        style={{
          width: item.width + 24,
          touchAction: interactive && !isEditingCaption ? 'none' : undefined,
        }}
        onPointerDown={handleFramePointerDown}
        onPointerMove={handleFramePointerMove}
        onPointerUp={handleFramePointerUp}
        onPointerCancel={handleFramePointerUp}
        className={`relative z-10 m-0 mounted-canvas-frame rounded-lg p-3 pb-2.5 transition-[box-shadow,border-color] duration-150 ${
          isConnectSource
            ? 'ring-4 ring-mineral-cyan/45 border-mineral-cyan dark:border-mineral-cyan-soft shadow-xuan-float'
            : isConnectMode
              ? 'hover:ring-2 hover:ring-mineral-cyan/50'
              : isSelected || isResizing
                ? 'ring-2 ring-gold-radiant/80 dark:ring-gold-radiant/75'
                : 'hover:ring-1 hover:ring-bamboo-deep/45 dark:hover:ring-bamboo-mid/45'
        } ${frameCursorClass}`}
      >
        {/* Connect Source Indicator Badge */}
        {isConnectSource && (
          <span className="pointer-events-none absolute -top-3.5 left-1/2 -translate-x-1/2 z-30 px-2.5 py-0.5 rounded-full bg-mineral-cyan text-xuan-elevated text-[11px] font-sans tracking-wide whitespace-nowrap shadow-sm">
            關聯起點
          </span>
        )}

        {/* Traditional silk-brocade corner mounting accents */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t-2 border-l-2 border-bamboo-deep/55 dark:border-bamboo-mid/55"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1.5 right-1.5 w-2.5 h-2.5 border-t-2 border-r-2 border-bamboo-deep/55 dark:border-bamboo-mid/55"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 left-1.5 w-2.5 h-2.5 border-b-2 border-l-2 border-bamboo-deep/55 dark:border-bamboo-mid/55"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b-2 border-r-2 border-bamboo-deep/55 dark:border-bamboo-mid/55"
        />

        {/* Inner matted painting viewport */}
        <div
          style={{ width: item.width, height: item.height }}
          className="relative overflow-hidden rounded-[3px] bg-xuan-paper dark:bg-night-ink border border-bamboo-deep/35 dark:border-bamboo-mid/30 shadow-inner"
        >
          <img
            src={item.src}
            alt={item.caption || '裱裝畫作'}
            draggable={false}
            className="w-full h-full object-cover block pointer-events-none"
          />

          {/* Live dimension indicator while actively resizing */}
          {isResizing && (
            <span className="pointer-events-none absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-full bg-ink-deep/85 text-xuan-elevated font-mono text-[11px] tabular-nums shadow-sm">
              {item.width} × {item.height}
            </span>
          )}
        </div>

        {/* Editable Regular Script calligraphy caption underneath the painting */}
        <figcaption
          className="mt-2 px-1 text-center"
          onPointerDown={(e) => {
            if (!isConnectMode) e.stopPropagation();
          }}
        >
          {isEditingCaption && !isConnectMode ? (
            <input
              ref={captionInputRef}
              type="text"
              value={captionDraft}
              placeholder="輸入畫框題跋⋯"
              onChange={(e) => setCaptionDraft(e.target.value)}
              onBlur={commitCaption}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitCaption();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setCaptionDraft(item.caption);
                  setIsEditingCaption(false);
                }
              }}
              className="font-kaiti text-base w-full bg-xuan-paper/80 dark:bg-night-ink/70 rounded px-1.5 py-0.5 text-center text-ink-deep dark:text-ink-paper-light outline-none border border-bamboo-deep/35 dark:border-bamboo-mid/35"
              aria-label="編輯畫框題跋"
            />
          ) : (
            <button
              type="button"
              disabled={!interactive || isConnectMode}
              onClick={(e) => {
                if (isConnectMode) return;
                e.stopPropagation();
                onSelect(item.id);
                setIsEditingCaption(true);
              }}
              className={`font-kaiti text-sm leading-snug tracking-wide w-full truncate px-1 py-0.5 rounded transition-colors duration-150 ${
                item.caption
                  ? 'text-ink-wash dark:text-bamboo-light hover:text-ink-deep dark:hover:text-ink-paper-light'
                  : 'text-ink-mist/80 hover:text-ink-wash dark:hover:text-bamboo-light'
              }`}
              title={isConnectMode ? '點擊畫框建立關聯線' : '點擊編輯題跋'}
            >
              {item.caption || (isSelected ? '點擊撰寫題跋⋯' : '無題墨畫')}
            </button>
          )}
        </figcaption>

        {/* Top-right Floating Micro-Control Pill: Zoom Out (-15%), Zoom In (+15%), Delete */}
        {interactive && !isConnectMode && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className={`absolute -top-3.5 right-1 z-30 flex items-center gap-0.5 rounded-full px-1 py-0.5 bg-xuan-elevated/95 dark:bg-night-elevated/95 border border-bamboo-deep/40 dark:border-bamboo-mid/45 shadow-xuan-float backdrop-blur-sm transition-opacity duration-150 ${
              controlsVisible
                ? 'opacity-100 pointer-events-auto'
                : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto'
            }`}
          >
            <button
              type="button"
              disabled={!canScaleDown}
              onClick={(e) => {
                e.stopPropagation();
                handleQuickScale(QUICK_SCALE_DOWN);
              }}
              aria-label="縮小畫框 15%"
              title="縮小 15%"
              className="w-6 h-6 rounded-full flex items-center justify-center text-bamboo-bark dark:text-bamboo-light hover:bg-xuan-warm dark:hover:bg-night-slate disabled:opacity-35 disabled:pointer-events-none transition-colors duration-150 tactile-press"
            >
              <Minus className="w-3.5 h-3.5 stroke-[2.2]" />
            </button>
            <button
              type="button"
              disabled={!canScaleUp}
              onClick={(e) => {
                e.stopPropagation();
                handleQuickScale(QUICK_SCALE_UP);
              }}
              aria-label="放大畫框 15%"
              title="放大 15%"
              className="w-6 h-6 rounded-full flex items-center justify-center text-bamboo-bark dark:text-bamboo-light hover:bg-xuan-warm dark:hover:bg-night-slate disabled:opacity-35 disabled:pointer-events-none transition-colors duration-150 tactile-press"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.2]" />
            </button>
            <span
              aria-hidden="true"
              className="w-px h-3.5 bg-bamboo-deep/25 dark:bg-bamboo-mid/30 mx-0.5"
            />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(item.id);
              }}
              aria-label="移除此裱裝畫框"
              title="移除畫框"
              className="w-6 h-6 rounded-full flex items-center justify-center text-cinnabar dark:text-cinnabar-soft hover:bg-cinnabar hover:text-xuan-elevated transition-colors duration-150 tactile-press"
            >
              <X className="w-3.5 h-3.5 stroke-[2.2]" />
            </button>
          </div>
        )}

        {/* Bottom-right Corner Resize Grip (32x32 hit area, aspect-ratio preserved by default) */}
        {interactive && !isConnectMode && (
          <button
            type="button"
            style={{ touchAction: 'none' }}
            onPointerDown={handleResizePointerDown}
            onPointerMove={handleResizePointerMove}
            onPointerUp={handleResizePointerUp}
            onPointerCancel={handleResizePointerUp}
            aria-label="拖曳調整畫框大小"
            title="拖曳等比例縮放畫框（按住 Shift 自由比例）"
            className={`absolute -bottom-3 -right-3 z-30 w-8 h-8 flex items-center justify-center cursor-nwse-resize transition-opacity duration-150 ${
              controlsVisible
                ? 'opacity-100 pointer-events-auto'
                : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto'
            }`}
          >
            <span
              className={`w-[26px] h-[26px] rounded-full border shadow-xuan-float flex items-center justify-center transition-colors duration-150 ${
                isResizing
                  ? 'bg-gold-radiant border-gold-deep text-xuan-elevated dark:text-night-ink'
                  : 'bg-xuan-elevated/95 dark:bg-night-elevated/95 border-bamboo-deep/60 dark:border-bamboo-mid/65 text-bamboo-bark dark:text-bamboo-light hover:bg-gold-radiant hover:text-xuan-elevated hover:border-gold-deep dark:hover:bg-gold-radiant dark:hover:text-night-ink'
              }`}
            >
              <svg
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                className="w-3.5 h-3.5"
              >
                <path
                  d="M3.5 7.5V3.5H7.5M12.5 8.5V12.5H8.5M3.8 3.8L12.2 12.2"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </button>
        )}
      </figure>
    </div>
  );
};

export default CanvasImageFrame;
