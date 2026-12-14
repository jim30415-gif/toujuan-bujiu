import React, { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { APP_COPY, INK_TEXT_COLORS } from '../data/mockData';
import type { BranchDirection, MindMapNode, MindMapTool } from '../types';

export interface MindMapNodeCardProps {
  readonly node: MindMapNode;
  readonly zoom: number;
  readonly isSelected: boolean;
  readonly isMultiSelected?: boolean;
  readonly canDelete?: boolean;
  readonly isEditing: boolean;
  readonly isConnectMode: boolean;
  readonly isConnectSource: boolean;
  readonly isDragging: boolean;
  readonly activeTool: MindMapTool;
  readonly onSelect: (nodeId: string, additive?: boolean) => void;
  readonly onStartEdit: (nodeId: string) => void;
  readonly onCommitText: (nodeId: string, nextText: string) => void;
  readonly onCancelEdit: () => void;
  readonly onAddBranch: (nodeId: string, direction: BranchDirection) => void;
  readonly onDeleteNode: (nodeId: string) => void;
  readonly onDragStart: (nodeId: string) => void;
  readonly onDragMove: (nodeId: string, nextX: number, nextY: number) => void;
  readonly onDragEnd: (nodeId: string, moved: boolean) => void;
  readonly onCanvasPanStart: (startClientX: number, startClientY: number) => void;
  readonly onCanvasPanMove: (clientX: number, clientY: number) => void;
  readonly onCanvasPanEnd: () => void;
  readonly onConnectClick: (nodeId: string) => void;
}

type CardPointerMode = 'pending-select-or-pan' | 'panning-canvas' | 'selected-drag-or-edit';

const DEFAULT_INK_HEX = INK_TEXT_COLORS[0].hex;

const DIRECTION_BUTTONS: readonly {
  readonly dir: BranchDirection;
  readonly label: string;
  readonly positionClass: string;
}[] = [
  {
    dir: 'top',
    label: '向上新增分支',
    positionClass: 'bottom-full -mb-0.5 left-1/2 -translate-x-1/2 items-end justify-center pb-1',
  },
  {
    dir: 'right',
    label: '向右新增分支',
    positionClass: 'left-full -ml-0.5 top-1/2 -translate-y-1/2 items-center justify-start pl-1',
  },
  {
    dir: 'bottom',
    label: '向下新增分支',
    positionClass: 'top-full -mt-0.5 left-1/2 -translate-x-1/2 items-start justify-center pt-1',
  },
  {
    dir: 'left',
    label: '向左新增分支',
    positionClass: 'right-full -mr-0.5 top-1/2 -translate-y-1/2 items-center justify-end pr-1',
  },
];

export const MindMapNodeCard: React.FC<MindMapNodeCardProps> = ({
  node,
  zoom,
  isSelected,
  isMultiSelected = false,
  canDelete,
  isEditing,
  isConnectMode,
  isConnectSource,
  isDragging,
  activeTool,
  onSelect,
  onStartEdit,
  onCommitText,
  onCancelEdit,
  onAddBranch,
  onDeleteNode,
  onDragStart,
  onDragMove,
  onDragEnd,
  onCanvasPanStart,
  onCanvasPanMove,
  onCanvasPanEnd,
  onConnectClick,
}) => {
  const [draftText, setDraftText] = useState(node.text);
  const [isHovered, setIsHovered] = useState(false);
  const [isPanningFromNode, setIsPanningFromNode] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const prevEditingRef = useRef(false);
  const pointerStateRef = useRef<{
    mode: CardPointerMode;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const isPlaceholderText =
    node.text === APP_COPY.defaultRootNodeText || node.text === APP_COPY.defaultChildNodeText;
  const resolvedCanDelete = canDelete ?? !node.isRoot;

  useEffect(() => {
    if (isEditing && !prevEditingRef.current) {
      setDraftText(isPlaceholderText ? '' : node.text);
      const frameId = window.requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
      prevEditingRef.current = true;
      return () => window.cancelAnimationFrame(frameId);
    }
    if (!isEditing) {
      prevEditingRef.current = false;
    }
  }, [isEditing, isPlaceholderText, node.text]);

  useEffect(() => {
    if (activeTool !== 'select' || isEditing) {
      setIsHovered(false);
    }
  }, [activeTool, isEditing]);

  const isInteractive = activeTool === 'select' || activeTool === 'connect';
  const showDirectionButtons =
    activeTool === 'select' && !isEditing && !isDragging && !isMultiSelected;
  const useThemeInk = node.textColor === DEFAULT_INK_HEX;

  const commitEditing = () => {
    const trimmed = draftText.trim();
    onCommitText(node.id, trimmed || APP_COPY.defaultRootNodeText);
  };

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isInteractive || isEditing) return;
    if (!e.isPrimary) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.stopPropagation();

    if (isConnectMode) {
      onConnectClick(node.id);
      return;
    }

    // Shift+Click or Ctrl/Cmd+Click toggles additive multi-selection immediately
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      onSelect(node.id, true);
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    pointerStateRef.current = {
      mode: isSelected ? 'selected-drag-or-edit' : 'pending-select-or-pan',
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: node.x,
      originY: node.y,
      moved: false,
    };
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = pointerStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    const dx = e.clientX - state.startClientX;
    const dy = e.clientY - state.startClientY;
    const dist = Math.hypot(dx, dy);

    if (state.mode === 'pending-select-or-pan') {
      if (dist > 5) {
        state.mode = 'panning-canvas';
        state.moved = true;
        setIsPanningFromNode(true);
        onCanvasPanStart(state.startClientX, state.startClientY);
        onCanvasPanMove(e.clientX, e.clientY);
      }
      return;
    }

    if (state.mode === 'panning-canvas') {
      onCanvasPanMove(e.clientX, e.clientY);
      return;
    }

    if (!state.moved && dist > 4) {
      state.moved = true;
      onDragStart(node.id);
    }

    if (state.moved) {
      const nextX = Math.round(state.originX + dx / zoom);
      const nextY = Math.round(state.originY + dy / zoom);
      onDragMove(node.id, nextX, nextY);
    }
  };

  const handleCardPointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = pointerStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    pointerStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const isCleanRelease = e.type === 'pointerup';

    if (state.mode === 'panning-canvas') {
      setIsPanningFromNode(false);
      onCanvasPanEnd();
      return;
    }

    if (state.mode === 'pending-select-or-pan') {
      if (isCleanRelease) {
        onSelect(node.id, false);
      }
      return;
    }

    if (state.moved) {
      onDragEnd(node.id, true);
    } else if (isCleanRelease) {
      if (isMultiSelected) {
        onSelect(node.id, false);
      } else {
        onStartEdit(node.id);
      }
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (activeTool !== 'select') return;
    e.stopPropagation();
    onSelect(node.id, false);
    onStartEdit(node.id);
  };

  const cardSurfaceClasses = node.isRoot
    ? 'bg-xuan-warm dark:bg-night-elevated border-2 border-gold-radiant/80 dark:border-gold-radiant/70 shadow-xuan-float px-7 py-3.5 min-w-[176px]'
    : 'bg-xuan-elevated dark:bg-night-slate border border-bamboo-deep/40 dark:border-bamboo-mid/40 shadow-xuan-whisper px-5 py-2.5 min-w-[152px]';

  const selectionClasses = isConnectSource
    ? 'ring-4 ring-mineral-cyan/45 border-mineral-cyan dark:border-mineral-cyan-soft shadow-xuan-float'
    : isSelected
      ? 'ring-2 ring-gold-radiant/75 dark:ring-gold-radiant/75 border-gold-radiant shadow-xuan-float'
      : isConnectMode
        ? 'hover:border-mineral-cyan hover:ring-2 hover:ring-mineral-cyan/30'
        : 'hover:border-bamboo-deep/75 dark:hover:border-bamboo-light/60';

  const cursorClass = isConnectMode
    ? 'cursor-crosshair'
    : isDragging || isPanningFromNode
      ? 'cursor-grabbing'
      : isEditing
        ? 'cursor-text'
        : isSelected
          ? 'cursor-move'
          : 'cursor-pointer';

  const handlesVisible = isSelected || isHovered;

  return (
    <div
      style={{
        transform: `translate3d(${node.x}px, ${node.y}px, 0) translate(-50%, -50%)`,
        transitionTimingFunction: isDragging ? undefined : 'var(--ease-out)',
      }}
      onPointerEnter={() => {
        if (activeTool === 'select' && !isEditing) {
          setIsHovered(true);
        }
      }}
      onPointerLeave={() => {
        setIsHovered(false);
      }}
      className={`group absolute left-0 top-0 p-10 select-none pointer-events-none ${
        isDragging
          ? 'z-[34]'
          : isEditing
            ? 'z-[32]'
            : isHovered
              ? 'z-[30]'
              : isSelected
                ? 'z-[26]'
                : 'z-[20]'
      } ${isDragging ? '' : 'transition-transform duration-200'}`}
    >
      {/* Seamless invisible hover bridge covering the card and all 4 '+' handles */}
      {showDirectionButtons && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 rounded-[28px] ${
            isHovered
              ? 'pointer-events-auto'
              : 'pointer-events-none group-hover:pointer-events-auto'
          }`}
        />
      )}

      <div className="relative z-10">
        {/* Main Calligraphy Node Card */}
        <div
          role="button"
          tabIndex={isInteractive ? 0 : -1}
          aria-label={`心智圖節點：${node.text}`}
          aria-selected={isSelected}
          style={isInteractive && !isEditing ? { touchAction: 'none' } : undefined}
          onPointerDown={handleCardPointerDown}
          onPointerMove={handleCardPointerMove}
          onPointerUp={handleCardPointerUpOrCancel}
          onPointerCancel={handleCardPointerUpOrCancel}
          onDoubleClick={handleDoubleClick}
          onKeyDown={(e) => {
            if (isEditing) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              onStartEdit(node.id);
            }
          }}
          className={`relative rounded-node max-w-[280px] ${cardSurfaceClasses} ${selectionClasses} ${cursorClass} ${
            isInteractive ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          {/* Subtle inner traditional corner accents on the root node */}
          {node.isRoot && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1.5 left-1.5 w-2 h-2 border-t border-l border-gold-deep/45 dark:border-gold-radiant/45 rounded-tl-[2px]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-1.5 right-1.5 w-2 h-2 border-b border-r border-gold-deep/45 dark:border-gold-radiant/45 rounded-br-[2px]"
              />
            </>
          )}

          {isEditing ? (
            <input
              ref={inputRef}
              type="text"
              data-node-editor="true"
              value={draftText}
              placeholder={APP_COPY.defaultRootNodeText}
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => setDraftText(e.target.value)}
              onBlur={commitEditing}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitEditing();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  onCancelEdit();
                }
              }}
              style={{
                fontSize: `${Math.max(16, node.fontSize)}px`,
                color: useThemeInk ? undefined : node.textColor,
              }}
              className={`font-kaiti bg-transparent outline-none text-center w-full min-w-[110px] leading-snug tracking-wide placeholder:text-ink-mist/75 ${
                node.isRoot ? 'font-semibold' : 'font-normal'
              } ${useThemeInk ? 'text-ink-deep dark:text-ink-paper-light' : ''}`}
              aria-label="編輯節點正楷文字"
            />
          ) : (
            <div
              style={{
                fontSize: `${node.fontSize}px`,
                color: isPlaceholderText || useThemeInk ? undefined : node.textColor,
              }}
              className={`font-kaiti text-center leading-snug tracking-wide ${
                (node.text || APP_COPY.defaultRootNodeText).length <= 10
                  ? 'whitespace-nowrap'
                  : 'break-words whitespace-pre-wrap'
              } ${node.isRoot ? 'font-semibold' : 'font-normal'} ${
                isPlaceholderText
                  ? 'text-ink-mist dark:text-ink-mist'
                  : useThemeInk
                    ? 'text-ink-deep dark:text-ink-paper-light'
                    : ''
              }`}
            >
              {node.text || APP_COPY.defaultRootNodeText}
            </div>
          )}

          {/* Connect Source Indicator Badge */}
          {isConnectSource && (
            <span className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-mineral-cyan text-xuan-elevated text-[11px] font-sans tracking-wide whitespace-nowrap shadow-sm">
              關聯起點
            </span>
          )}
        </div>

        {/* Discreet Delete Button for deletable nodes when singly selected */}
        {resolvedCanDelete &&
          isSelected &&
          !isMultiSelected &&
          !isEditing &&
          activeTool === 'select' && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onDeleteNode(node.id);
            }}
            aria-label={node.isRoot ? '刪除此核心節點與其分支' : '刪除此分支節點與子分支'}
            title={node.isRoot ? '刪除核心節點' : '刪除分支節點'}
            className="pointer-events-auto absolute -top-3 -right-3 w-7 h-7 flex items-center justify-center z-30 tactile-press"
          >
            <span className="w-6 h-6 rounded-full bg-xuan-elevated dark:bg-night-elevated border border-cinnabar/45 text-cinnabar dark:text-cinnabar-soft shadow-xuan-whisper hover:bg-cinnabar hover:text-xuan-elevated hover:border-cinnabar flex items-center justify-center transition-colors duration-150">
              <Trash2 className="w-3 h-3" />
            </span>
          </button>
        )}

        {/* 4-Directional Circular '+' Fan Expansion Buttons (36x36 hitbox, 26x26 visible badge) */}
        {showDirectionButtons &&
          DIRECTION_BUTTONS.map(({ dir, label, positionClass }) => (
            <button
              key={dir}
              type="button"
              aria-label={label}
              title={label}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onAddBranch(node.id, dir);
              }}
              className={`absolute ${positionClass} w-9 h-9 flex z-20 transition-opacity duration-150 tactile-press ${
                handlesVisible
                  ? 'opacity-100 pointer-events-auto'
                  : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto'
              }`}
            >
              <span className="w-[26px] h-[26px] rounded-full bg-xuan-elevated/95 dark:bg-night-elevated/95 border border-bamboo-deep/55 dark:border-bamboo-mid/60 text-bamboo-bark dark:text-bamboo-light shadow-xuan-whisper hover:bg-gold-radiant hover:text-xuan-elevated hover:border-gold-deep dark:hover:bg-gold-radiant dark:hover:text-night-ink flex items-center justify-center transition-colors duration-150">
                <Plus className="w-3.5 h-3.5 stroke-[2.4]" />
              </span>
            </button>
          ))}
      </div>
    </div>
  );
};

export default MindMapNodeCard;
