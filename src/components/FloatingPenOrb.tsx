import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Brush,
  Eraser,
  EyeOff,
  Highlighter,
  LayoutGrid,
  MousePointer2,
  Settings2,
} from 'lucide-react';
import type { FloatingOrbSettings, MindMapTool, QuickSwitchTool } from '../types';

export interface FloatingPenOrbProps {
  readonly activeTool: MindMapTool;
  readonly settings: FloatingOrbSettings;
  readonly onChangeTool: (tool: MindMapTool) => void;
  readonly onUpdateSettings: (patch: Partial<FloatingOrbSettings>) => void;
}

const ORB_TOOLS: readonly {
  readonly id: QuickSwitchTool;
  readonly label: string;
  readonly shortLabel: string;
}[] = [
  { id: 'select', label: '選取', shortLabel: '選' },
  { id: 'brush', label: '畫筆', shortLabel: '筆' },
  { id: 'highlighter', label: '螢光筆', shortLabel: '螢' },
  { id: 'eraser', label: '橡皮擦', shortLabel: '擦' },
];

function renderToolIcon(tool: QuickSwitchTool | MindMapTool, className = 'w-4 h-4') {
  switch (tool) {
    case 'brush':
      return <Brush className={className} />;
    case 'highlighter':
      return <Highlighter className={className} />;
    case 'eraser':
      return <Eraser className={className} />;
    default:
      return <MousePointer2 className={className} />;
  }
}

function getToolLabel(tool: QuickSwitchTool | MindMapTool): string {
  const found = ORB_TOOLS.find((t) => t.id === tool);
  return found ? found.label : '選取';
}

export const FloatingPenOrb: React.FC<FloatingPenOrbProps> = ({
  activeTool,
  settings,
  onChangeTool,
  onUpdateSettings,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    readonly pointerId: number;
    readonly startClientX: number;
    readonly startClientY: number;
    readonly originX: number;
    readonly originY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    if (!expanded && !configOpen) return;
    const handleOutside = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setExpanded(false);
        setConfigOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutside);
    return () => window.removeEventListener('pointerdown', handleOutside);
  }, [expanded, configOpen]);

  if (!settings.visible) return null;

  const isOnRightHalf = settings.x > 0.55;
  const isNearBottom = settings.y > 0.7;

  const handleOrbPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore capture failures
    }
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: settings.x,
      originY: settings.y,
      moved: false,
    };
  };

  const handleOrbPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 7) return;
      drag.moved = true;
      setIsDragging(true);
      setExpanded(false);
      setConfigOpen(false);
    }
    const vw = Math.max(320, window.innerWidth);
    const vh = Math.max(320, window.innerHeight);
    const nextX = Math.max(0.05, Math.min(0.95, drag.originX + dx / vw));
    const nextY = Math.max(0.14, Math.min(0.9, drag.originY + dy / vh));
    onUpdateSettings({ x: nextX, y: nextY });
  };

  const handleOrbPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const moved = drag.moved;
    dragRef.current = null;
    setIsDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore release failures
    }

    if (moved) return;

    // Short tap action based on configured mode
    if (settings.mode === 'toggle') {
      const [toolA, toolB] = settings.pair;
      const nextTool: QuickSwitchTool = activeTool === toolA ? toolB : toolA;
      onChangeTool(nextTool);
    } else {
      setConfigOpen(false);
      setExpanded((prev) => !prev);
    }
  };

  const [pairA, pairB] = settings.pair;
  const nextToggleTarget: QuickSwitchTool = activeTool === pairA ? pairB : pairA;

  return (
    <div
      ref={rootRef}
      data-floating-pen-orb="true"
      style={{
        left: `${Math.round(settings.x * 1000) / 10}%`,
        top: `${Math.round(settings.y * 1000) / 10}%`,
        transform: 'translate(-50%, -50%)',
      }}
      className="fixed z-40 select-none touch-none"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Expanded Tool Picker Pill (expand mode) */}
      {expanded && settings.mode === 'expand' && (
        <div
          className={`absolute ${
            isOnRightHalf ? 'right-14' : 'left-14'
          } top-1/2 -translate-y-1/2 flex items-center gap-1 p-1.5 rounded-full bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-line dark:border-night-line shadow-nodes-card`}
        >
          {ORB_TOOLS.map((item) => {
            const selected = activeTool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onChangeTool(item.id);
                  setExpanded(false);
                }}
                title={item.label}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors tactile-press ${
                  selected
                    ? 'bg-ink text-surface dark:bg-rootStroke dark:text-night-ink'
                    : 'text-muted dark:text-ink-mist hover:bg-paper dark:hover:bg-night-elevated hover:text-ink dark:hover:text-ink-paper-light'
                }`}
              >
                {renderToolIcon(item.id, 'w-3.5 h-3.5')}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Orb Settings Popover */}
      {configOpen && (
        <div
          data-orb-config-popover="true"
          className={`absolute ${isOnRightHalf ? 'right-0' : 'left-0'} ${
            isNearBottom ? 'bottom-14' : 'top-14'
          } w-64 rounded-2xl p-3 bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-line dark:border-night-line shadow-nodes-card space-y-3 text-xs text-ink dark:text-ink-paper-light`}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold">快捷切換球設定</span>
            <button
              type="button"
              onClick={() => {
                setConfigOpen(false);
                onUpdateSettings({ visible: false });
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] text-muted dark:text-ink-mist hover:text-danger hover:bg-danger/10 transition-colors"
            >
              <EyeOff className="w-3 h-3" />
              <span>隱藏小球</span>
            </button>
          </div>

          {/* Mode Selector */}
          <div className="space-y-1.5">
            <span className="text-[11px] text-muted dark:text-ink-mist">點擊小球行為</span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateSettings({ mode: 'toggle' })}
                className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl border font-medium transition-colors ${
                  settings.mode === 'toggle'
                    ? 'bg-ink text-surface dark:bg-rootStroke dark:text-night-ink border-ink dark:border-rootStroke'
                    : 'bg-paper dark:bg-night-elevated border-line dark:border-night-border text-muted dark:text-ink-mist'
                }`}
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>兩工具快切</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ mode: 'expand' })}
                className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl border font-medium transition-colors ${
                  settings.mode === 'expand'
                    ? 'bg-ink text-surface dark:bg-rootStroke dark:text-night-ink border-ink dark:border-rootStroke'
                    : 'bg-paper dark:bg-night-elevated border-line dark:border-night-border text-muted dark:text-ink-mist'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>展開選工具</span>
              </button>
            </div>
          </div>

          {/* Custom Pair Selector when in toggle mode */}
          {settings.mode === 'toggle' && (
            <div className="space-y-2 pt-1 border-t border-line/70 dark:border-night-line">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-muted dark:text-ink-mist shrink-0">工具 A</span>
                <div className="flex items-center gap-1">
                  {ORB_TOOLS.map((t) => (
                    <button
                      key={`pairA-${t.id}`}
                      type="button"
                      onClick={() => {
                        if (t.id === pairB) {
                          onUpdateSettings({ pair: [pairB, pairA] });
                        } else {
                          onUpdateSettings({ pair: [t.id, pairB] });
                        }
                      }}
                      className={`px-2 py-0.5 rounded-lg text-[11px] border ${
                        pairA === t.id
                          ? 'bg-sageFill dark:bg-sageStroke/25 border-sageStroke text-sageStroke dark:text-highlight-celadon font-semibold'
                          : 'bg-paper dark:bg-night-elevated border-line dark:border-night-border text-muted dark:text-ink-mist'
                      }`}
                    >
                      {t.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-muted dark:text-ink-mist shrink-0">工具 B</span>
                <div className="flex items-center gap-1">
                  {ORB_TOOLS.map((t) => (
                    <button
                      key={`pairB-${t.id}`}
                      type="button"
                      onClick={() => {
                        if (t.id === pairA) {
                          onUpdateSettings({ pair: [pairB, pairA] });
                        } else {
                          onUpdateSettings({ pair: [pairA, t.id] });
                        }
                      }}
                      className={`px-2 py-0.5 rounded-lg text-[11px] border ${
                        pairB === t.id
                          ? 'bg-sageFill dark:bg-sageStroke/25 border-sageStroke text-sageStroke dark:text-highlight-celadon font-semibold'
                          : 'bg-paper dark:bg-night-elevated border-line dark:border-night-border text-muted dark:text-ink-mist'
                      }`}
                    >
                      {t.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <p className="text-[10.5px] text-muted-soft dark:text-ink-mist leading-snug">
            按住小球拖曳可停靠在螢幕任意位置；可隨時從上方工具列重新開啟顯示。
          </p>
        </div>
      )}

      {/* Main Draggable Orb + Tiny Settings Badge */}
      <div className="relative">
        <button
          type="button"
          data-orb-main-btn="true"
          onPointerDown={handleOrbPointerDown}
          onPointerMove={handleOrbPointerMove}
          onPointerUp={handleOrbPointerUp}
          onPointerCancel={handleOrbPointerUp}
          title={
            settings.mode === 'toggle'
              ? `點擊快速切換至「${getToolLabel(nextToggleTarget)}」（拖曳可移動球位置）`
              : '點擊展開工具選單（拖曳可移動球位置）'
          }
          aria-label="觸控筆快捷切換球"
          className={`w-12 h-12 rounded-full flex flex-col items-center justify-center gap-0.5 border-2 shadow-nodes-card backdrop-blur-md transition-transform duration-150 ${
            isDragging
              ? 'scale-105 cursor-grabbing bg-ink text-surface border-rootStroke dark:bg-rootStroke dark:text-night-ink'
              : 'bg-surface/95 dark:bg-night-slate/95 text-ink dark:text-ink-paper-light border-borderStrong dark:border-night-border hover:border-rootStroke cursor-pointer tactile-press'
          }`}
        >
          {renderToolIcon(activeTool, 'w-4 h-4')}
          <span className="text-[9px] font-bold leading-none opacity-80">
            {settings.mode === 'toggle' ? `⇄${getToolLabel(nextToggleTarget).slice(0, 1)}` : '工具'}
          </span>
        </button>

        {/* Mini gear badge to configure orb mode / hide orb */}
        <button
          type="button"
          data-orb-settings-btn="true"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded(false);
            setConfigOpen((prev) => !prev);
          }}
          aria-label="調整快捷切換球設定"
          title="調整快捷切換球設定（展開 / 雙工具切換 / 隱藏）"
          className={`absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full flex items-center justify-center border shadow-sm transition-colors ${
            configOpen
              ? 'bg-ink text-surface border-ink dark:bg-rootStroke dark:text-night-ink dark:border-rootStroke'
              : 'bg-surface dark:bg-night-elevated text-muted dark:text-ink-mist border-line dark:border-night-border hover:text-ink dark:hover:text-ink-paper-light'
          }`}
        >
          <Settings2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};

export default FloatingPenOrb;
