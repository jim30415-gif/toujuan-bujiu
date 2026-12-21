import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BoxSelect,
  Brush,
  ClipboardPaste,
  Copy,
  Eraser,
  FileDown,
  Highlighter,
  ImagePlus,
  Link2,
  Loader2,
  LocateFixed,
  MousePointer2,
  PaintBucket,
  PlusCircle,
  Sparkles,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  APP_COPY,
  BRUSH_SIZE_OPTIONS,
  FONT_SIZE_OPTIONS,
  HIGHLIGHTER_COLORS,
  INK_TEXT_COLORS,
  NODE_CARD_COLORS,
} from '../data/mockData';
import type {
  CloudSyncState,
  CollaboratorPresence,
  MindMapNode,
  MindMapTool,
} from '../types';
import {
  COLOR_WHEEL_GRADIENT,
  colorsMatch,
  colorStringToHexInput,
  hexToHighlighterRgba,
  normalizeHexColor,
} from '../utils/colorUtils';

export interface MindMapToolbarProps {
  readonly subjectName: string;
  readonly groupName: string;
  readonly cloud: CloudSyncState;
  readonly members: readonly CollaboratorPresence[];
  readonly activeTool: MindMapTool;
  readonly selectedNode: MindMapNode | null;
  readonly selectedCount?: number;
  readonly canPaste?: boolean;
  readonly defaultFontSize: number;
  readonly defaultTextColor: string;
  readonly defaultNodeColor: string;
  readonly brushColor: string;
  readonly brushSize: number;
  readonly highlighterColor: string;
  readonly strokeCount: number;
  readonly canUndo: boolean;
  readonly zoom: number;
  readonly isExportingPdf: boolean;
  readonly connectStatusText?: string | null;
  readonly onBackToGroup: () => void;
  readonly onChangeTool: (tool: MindMapTool) => void;
  readonly onAddCoreNode?: () => void;
  readonly onCopySelected?: () => void;
  readonly onPasteClipboard?: () => void;
  readonly onDeleteSelected?: () => void;
  readonly onClearSelection?: () => void;
  readonly onChangeFontSize: (nextSize: number) => void;
  readonly onChangeTextColor: (hex: string) => void;
  readonly onChangeNodeColor: (hex: string) => void;
  readonly onChangeBrushColor: (hex: string) => void;
  readonly onChangeBrushSize: (size: number) => void;
  readonly onChangeHighlighterColor: (hex: string) => void;
  readonly onClearStrokes: () => void;
  readonly onOpenInsertImage: () => void;
  readonly onExportPdf: () => void;
  readonly onOpenPdfImport: () => void;
  readonly onUndo: () => void;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onResetView: () => void;
  readonly onCancelConnect?: () => void;
}

interface ColorWheelPickerPillProps {
  readonly value: string;
  readonly isCustomActive: boolean;
  readonly displayHex?: string;
  readonly title: string;
  readonly ariaLabel: string;
  readonly pickerTestKey: 'text' | 'node' | 'brush' | 'highlighter';
  readonly onChange: (hex: string) => void;
}

const ColorWheelPickerPill: React.FC<ColorWheelPickerPillProps> = ({
  value,
  isCustomActive,
  displayHex,
  title,
  ariaLabel,
  pickerTestKey,
  onChange,
}) => {
  const swatchHex = displayHex ?? value;
  const dataAttrs =
    pickerTestKey === 'text'
      ? { 'data-text-color-picker': 'true' }
      : pickerTestKey === 'node'
        ? { 'data-node-color-picker': 'true' }
        : pickerTestKey === 'brush'
          ? { 'data-brush-color-picker': 'true' }
          : { 'data-highlighter-color-picker': 'true' };

  return (
    <label
      title={title}
      className={`relative inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs border cursor-pointer shrink-0 transition-colors duration-150 ${
        isCustomActive
          ? 'border-rootStroke bg-rootFill/60 dark:bg-night-elevated text-ink dark:text-ink-paper-light font-medium'
          : 'border-line dark:border-night-border text-muted dark:text-ink-mist hover:border-borderStrong hover:text-ink dark:hover:text-ink-paper-light'
      }`}
    >
      <span
        aria-hidden="true"
        style={{ background: COLOR_WHEEL_GRADIENT }}
        className="w-4 h-4 rounded-full p-[2px] shrink-0 flex items-center justify-center shadow-sm"
      >
        <span
          style={isCustomActive ? { backgroundColor: swatchHex } : undefined}
          className={`w-full h-full rounded-full ${
            isCustomActive ? '' : 'bg-surface dark:bg-night-slate'
          }`}
        />
      </span>
      <span>調色盤</span>
      {isCustomActive && (
        <span className="hidden sm:inline font-mono text-[10px] uppercase opacity-75">
          {swatchHex}
        </span>
      )}
      <input
        type="color"
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        {...dataAttrs}
      />
    </label>
  );
};

function getSealAccentClass(token: CollaboratorPresence['accentToken']): string {
  switch (token) {
    case 'cinnabar':
      return 'bg-cinnabar text-xuan-elevated';
    case 'mineral-cyan':
      return 'bg-mineral-cyan text-xuan-elevated';
    case 'pine-jade':
      return 'bg-pine-jade text-xuan-elevated';
    case 'gold-radiant':
      return 'bg-gold-deep text-xuan-elevated';
  }
}

export const MindMapToolbar: React.FC<MindMapToolbarProps> = ({
  subjectName,
  groupName,
  cloud,
  members,
  activeTool,
  selectedNode,
  selectedCount = 0,
  canPaste = false,
  defaultFontSize,
  defaultTextColor,
  defaultNodeColor,
  brushColor,
  brushSize,
  highlighterColor,
  strokeCount,
  canUndo,
  zoom,
  isExportingPdf,
  connectStatusText = null,
  onBackToGroup,
  onChangeTool,
  onAddCoreNode,
  onCopySelected,
  onPasteClipboard,
  onDeleteSelected,
  onClearSelection,
  onChangeFontSize,
  onChangeTextColor,
  onChangeNodeColor,
  onChangeBrushColor,
  onChangeBrushSize,
  onChangeHighlighterColor,
  onClearStrokes,
  onOpenInsertImage,
  onExportPdf,
  onOpenPdfImport,
  onUndo,
  onZoomIn,
  onZoomOut,
  onResetView,
  onCancelConnect,
}) => {
  const [activeColorTray, setActiveColorTray] = useState<'none' | 'text' | 'node'>('none');

  const activeFontSize = selectedNode?.fontSize ?? defaultFontSize;
  const activeTextColor = selectedNode?.textColor ?? defaultTextColor;
  const activeNodeColor = selectedNode
    ? normalizeHexColor(selectedNode.nodeColor) ?? ''
    : normalizeHexColor(defaultNodeColor) ?? '';

  const activeTextPreset = useMemo(
    () => INK_TEXT_COLORS.find((item) => colorsMatch(item.hex, activeTextColor)) ?? null,
    [activeTextColor],
  );
  const activeNodePreset = useMemo(
    () => NODE_CARD_COLORS.find((item) => colorsMatch(item.hex, activeNodeColor)) ?? null,
    [activeNodeColor],
  );
  const isCustomTextColor = !activeTextPreset;
  const isCustomNodeColor = Boolean(activeNodeColor) && !activeNodePreset;
  const isCustomBrushColor = !INK_TEXT_COLORS.some((item) => colorsMatch(item.hex, brushColor));
  const isCustomHighlighterColor = !HIGHLIGHTER_COLORS.some((item) =>
    colorsMatch(item.hex, highlighterColor),
  );

  const currentFontIdx = useMemo(() => {
    const exact = FONT_SIZE_OPTIONS.indexOf(activeFontSize);
    if (exact >= 0) return exact;
    let closestIdx = 0;
    let minDiff = Infinity;
    FONT_SIZE_OPTIONS.forEach((size, idx) => {
      const diff = Math.abs(size - activeFontSize);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = idx;
      }
    });
    return closestIdx;
  }, [activeFontSize]);

  const canDecreaseFont = currentFontIdx > 0;
  const canIncreaseFont = currentFontIdx < FONT_SIZE_OPTIONS.length - 1;

  const handleDecreaseFont = () => {
    if (!canDecreaseFont) return;
    onChangeFontSize(FONT_SIZE_OPTIONS[currentFontIdx - 1]);
  };

  const handleIncreaseFont = () => {
    if (!canIncreaseFont) return;
    onChangeFontSize(FONT_SIZE_OPTIONS[currentFontIdx + 1]);
  };

  const handleToolSelect = (tool: MindMapTool) => {
    setActiveColorTray('none');
    onChangeTool(tool);
  };

  const handleToggleColorTray = (tray: 'text' | 'node') => {
    if (activeTool === 'brush' || activeTool === 'highlighter' || activeTool === 'eraser') {
      onChangeTool('select');
      setActiveColorTray(tray);
      return;
    }
    setActiveColorTray((prev) => (prev === tray ? 'none' : tray));
  };

  const toolsCopy = APP_COPY.mindMapScene.tools;

  const modeItems: readonly {
    readonly id: MindMapTool;
    readonly label: string;
    readonly icon: React.ReactNode;
  }[] = [
    { id: 'select', label: toolsCopy.select, icon: <MousePointer2 className="w-4 h-4" /> },
    { id: 'marquee', label: '框選複選', icon: <BoxSelect className="w-4 h-4" /> },
    { id: 'brush', label: toolsCopy.brush, icon: <Brush className="w-4 h-4" /> },
    { id: 'highlighter', label: toolsCopy.highlighter, icon: <Highlighter className="w-4 h-4" /> },
    { id: 'eraser', label: toolsCopy.eraser, icon: <Eraser className="w-4 h-4" /> },
    { id: 'connect', label: toolsCopy.connect, icon: <Link2 className="w-4 h-4" /> },
  ];

  const showDrawingSubBar =
    activeTool === 'brush' || activeTool === 'highlighter' || activeTool === 'eraser';
  const showTextColorSubBar = !showDrawingSubBar && activeColorTray === 'text';
  const showNodeColorSubBar = !showDrawingSubBar && activeColorTray === 'node';
  const showMultiSelectSubBar =
    !showDrawingSubBar &&
    !showTextColorSubBar &&
    !showNodeColorSubBar &&
    !connectStatusText &&
    selectedCount >= 2;

  const syncDotClass =
    cloud.syncStatus === 'syncing'
      ? 'bg-gold-radiant'
      : cloud.connected
        ? 'bg-pine-jade'
        : 'bg-ink-mist';

  return (
    <header
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      className="fixed top-2.5 inset-x-2.5 sm:inset-x-4 z-40 pointer-events-none flex flex-col items-center gap-2"
    >
      {/* Main Floating Nodes Glass Toolbar */}
      <div
        data-mindmap-toolbar-header="true"
        className="pointer-events-auto max-w-full bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-line dark:border-night-line shadow-nodes-pill rounded-2xl px-2 py-1.5"
      >
        <div
          data-mindmap-toolbar-inner="true"
          className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap sm:overflow-visible items-center justify-start sm:justify-center gap-x-1 lg:gap-x-1.5 gap-y-1.5"
        >
          {/* 1. Back button + Subject Title */}
          <div className="flex items-center gap-1 lg:gap-1.5 shrink-0 pr-0.5">
            <button
              type="button"
              onClick={onBackToGroup}
              title={`${APP_COPY.mindMapScene.backToIslands}（${groupName}）`}
              aria-label={APP_COPY.mindMapScene.backToIslands}
              className="inline-flex items-center gap-1 lg:gap-1.5 px-2 lg:px-2.5 py-1.5 rounded-xl text-xs sm:text-sm font-medium text-ink dark:text-ink-paper-light bg-paper dark:bg-night-elevated hover:bg-xuan-warm dark:hover:bg-night-border border border-line dark:border-night-border transition-colors duration-150 tactile-press shrink-0"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline">
                {APP_COPY.mindMapScene.backToIslands}
              </span>
            </button>

            <div className="flex flex-col justify-center px-1 lg:px-1.5 max-w-[84px] sm:max-w-[104px] lg:max-w-[152px]">
              <span className="text-sm sm:text-base font-bold tracking-tight text-ink dark:text-ink-paper-light truncate leading-tight">
                {subjectName}
              </span>
              <span className="text-[10px] text-muted dark:text-ink-mist truncate leading-tight hidden lg:block">
                {groupName}
              </span>
            </div>
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-6 bg-line dark:bg-night-line shrink-0"
          />

          {/* 2. Mode Selector (select, marquee, brush, highlighter, eraser, connect) */}
          <div
            role="toolbar"
            aria-label="繪圖與節點工具列"
            className="flex items-center gap-0.5 bg-paper dark:bg-night-elevated/90 p-0.5 rounded-xl border border-line dark:border-night-line shrink-0"
          >
            {modeItems.map((item) => {
              const isActive = activeTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isActive}
                  title={item.label}
                  onClick={() => handleToolSelect(item.id)}
                  className={`inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-lg text-xs font-medium shrink-0 transition-colors duration-150 ${
                    isActive
                      ? item.id === 'connect'
                        ? 'bg-blueStroke text-surface shadow-sm'
                        : 'bg-ink text-surface dark:bg-rootStroke dark:text-night-ink shadow-sm'
                      : 'text-muted dark:text-ink-paper-light/80 hover:bg-surface dark:hover:bg-night-slate'
                  }`}
                >
                  {item.icon}
                  <span className="hidden 2xl:inline">{item.label}</span>
                </button>
              );
            })}
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-6 bg-line dark:bg-night-line shrink-0"
          />

          {/* 3. Typography Controls: Font Size (A- / px / A+) + Text Color Swatch Toggle */}
          <div className="flex items-center gap-1 shrink-0">
            <div className="flex items-center rounded-xl bg-paper dark:bg-night-elevated/90 border border-line dark:border-night-line p-0.5">
              <button
                type="button"
                disabled={!canDecreaseFont}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleDecreaseFont}
                title="縮小字級"
                aria-label="縮小字級"
                className="px-1.5 py-1 rounded-lg text-xs font-semibold text-ink dark:text-ink-paper-light hover:bg-surface dark:hover:bg-night-slate disabled:opacity-35"
              >
                A-
              </button>
              <span
                title={selectedNode ? '目前選取節點字級' : '新節點預設字級'}
                className="px-0.5 lg:px-1 text-[11px] font-mono tabular-nums text-muted dark:text-ink-mist min-w-[24px] lg:min-w-[28px] text-center"
              >
                {activeFontSize}
              </span>
              <button
                type="button"
                disabled={!canIncreaseFont}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleIncreaseFont}
                title="放大字級"
                aria-label="放大字級"
                className="px-1.5 py-1 rounded-lg text-xs font-semibold text-ink dark:text-ink-paper-light hover:bg-surface dark:hover:bg-night-slate disabled:opacity-35"
              >
                A+
              </button>
            </div>

            <button
              type="button"
              data-text-color-trigger="true"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggleColorTray('text')}
              aria-expanded={showTextColorSubBar}
              aria-label="文字顏色與調色盤"
              title={`文字顏色：${activeTextPreset ? activeTextPreset.name : activeTextColor.toUpperCase()}`}
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-xl border text-xs shrink-0 transition-colors duration-150 ${
                showTextColorSubBar
                  ? 'border-rootStroke bg-rootFill/60 dark:bg-night-elevated text-ink dark:text-ink-paper-light'
                  : 'border-line dark:border-night-border bg-paper dark:bg-night-elevated/90 text-ink dark:text-ink-paper-light hover:border-borderStrong'
              }`}
            >
              <span className="flex flex-col items-center justify-center leading-none">
                <span className="text-[12px] font-bold tracking-tight">A</span>
                <span
                  style={{ backgroundColor: activeTextColor }}
                  className="w-4 h-[3px] rounded-full mt-0.5 border border-ink/15 dark:border-surface/30"
                />
              </span>
              <span className="hidden 2xl:inline">
                {activeTextPreset ? activeTextPreset.name : '自訂字色'}
              </span>
            </button>

            <button
              type="button"
              data-node-color-trigger="true"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggleColorTray('node')}
              aria-expanded={showNodeColorSubBar}
              aria-label="節點底色與調色盤"
              title={`節點底色：${activeNodeColor ? (activeNodePreset?.name ?? activeNodeColor) : '預設'}`}
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-xl border text-xs shrink-0 transition-colors duration-150 ${
                showNodeColorSubBar
                  ? 'border-rootStroke bg-rootFill/60 dark:bg-night-elevated text-ink dark:text-ink-paper-light'
                  : 'border-line dark:border-night-border bg-paper dark:bg-night-elevated/90 text-ink dark:text-ink-paper-light hover:border-borderStrong'
              }`}
            >
              <span className="flex flex-col items-center justify-center leading-none">
                <PaintBucket className="w-3.5 h-3.5 shrink-0" />
                <span
                  style={activeNodeColor ? { backgroundColor: activeNodeColor } : undefined}
                  className={`w-4 h-[3px] rounded-full mt-0.5 ${
                    activeNodeColor
                      ? 'border border-ink/15 dark:border-surface/30'
                      : 'bg-rootFill border border-rootStroke/70'
                  }`}
                />
              </span>
              <span className="hidden 2xl:inline">
                {activeNodeColor ? (activeNodePreset?.name ?? '自訂底色') : '節點底色'}
              </span>
            </button>
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-6 bg-line dark:bg-night-line shrink-0"
          />

          {/* 4. Add Core Root Node + Insert Image + AI PDF Import + Export PDF */}
          <div className="flex items-center gap-1 shrink-0">
            {onAddCoreNode && (
              <button
                type="button"
                onClick={onAddCoreNode}
                title="新增核心點（獨立初始節點）"
                aria-label="新增核心點"
                className="inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-xl text-xs font-medium text-ink dark:text-ink-paper-light bg-rootFill/75 dark:bg-night-elevated hover:bg-rootFill dark:hover:bg-night-border border border-rootStroke/60 transition-colors duration-150 tactile-press shrink-0"
              >
                <PlusCircle className="w-4 h-4 text-gold-deep dark:text-rootStroke shrink-0" />
                <span className="hidden xl:inline">核心點</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenInsertImage}
              title={toolsCopy.addImage}
              className="inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-xl text-xs font-medium text-ink dark:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated border border-transparent hover:border-line dark:hover:border-night-border transition-colors duration-150 tactile-press shrink-0"
            >
              <ImagePlus className="w-4 h-4 text-muted dark:text-ink-mist shrink-0" />
              <span className="hidden xl:inline">{toolsCopy.addImage}</span>
            </button>

            <button
              type="button"
              onClick={onOpenPdfImport}
              title={toolsCopy.importPdf}
              className="inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-xl text-xs font-medium text-gold-deep dark:text-gold-glow bg-rootFill/70 dark:bg-rootStroke/20 hover:bg-rootFill dark:hover:bg-rootStroke/30 border border-rootStroke/50 transition-colors duration-150 tactile-press shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline lg:hidden">AI</span>
              <span className="hidden lg:inline 2xl:hidden">AI PDF</span>
              <span className="hidden 2xl:inline">{toolsCopy.importPdf}</span>
            </button>

            <button
              type="button"
              disabled={isExportingPdf}
              onClick={onExportPdf}
              title={toolsCopy.exportPdf}
              className="inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-xl text-xs font-medium text-ink dark:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated border border-line dark:border-night-border disabled:opacity-55 transition-colors duration-150 tactile-press shrink-0"
            >
              {isExportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-gold-deep dark:text-rootStroke shrink-0" />
              ) : (
                <FileDown className="w-3.5 h-3.5 text-danger dark:text-danger-soft shrink-0" />
              )}
              <span className="hidden xl:inline 2xl:hidden">匯出</span>
              <span className="hidden 2xl:inline">{toolsCopy.exportPdf}</span>
            </button>
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-6 bg-line dark:bg-night-line shrink-0"
          />

          {/* 5. Undo & Zoom Controls */}
          <div className="flex items-center gap-0.5 lg:gap-1 shrink-0">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title={`${toolsCopy.undo} (Ctrl+Z)`}
              aria-label={toolsCopy.undo}
              className="p-1.5 rounded-xl text-ink dark:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated disabled:opacity-35"
            >
              <Undo2 className="w-4 h-4" />
            </button>

            <div className="flex items-center rounded-xl bg-paper dark:bg-night-elevated/90 border border-line dark:border-night-line p-0.5">
              <button
                type="button"
                onClick={onZoomOut}
                title="縮小畫布"
                aria-label="縮小畫布"
                className="p-1 rounded-lg text-muted dark:text-ink-paper-light hover:bg-surface dark:hover:bg-night-slate"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onResetView}
                title="重設為 100% 並置中"
                className="px-0.5 lg:px-1 py-0.5 text-[11px] font-mono tabular-nums text-ink dark:text-ink-paper-light hover:text-gold-deep dark:hover:text-rootStroke min-w-[36px] lg:min-w-[40px]"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={onZoomIn}
                title="放大畫布"
                aria-label="放大畫布"
                className="p-1 rounded-lg text-muted dark:text-ink-paper-light hover:bg-surface dark:hover:bg-night-slate"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onResetView}
              title={toolsCopy.recenter}
              aria-label={toolsCopy.recenter}
              className="p-1.5 rounded-xl text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-6 bg-line dark:bg-night-line shrink-0"
          />

          {/* 6. Live Collaborators & Cloud Sync Indicator Pill */}
          <div
            data-toolbar-collaborators="true"
            title={
              cloud.connected
                ? `${cloud.providerName} · ${APP_COPY.cloudModal.connectedBadge}`
                : APP_COPY.cloudModal.disconnectedBadge
            }
            className="hidden lg:flex items-center gap-1.5 px-2 py-1 rounded-full bg-paper dark:bg-night-elevated/90 border border-line dark:border-night-border shrink-0"
          >
            <div className="flex items-center -space-x-1.5">
              {members.slice(0, 3).map((member) => (
                <span
                  key={member.id}
                  title={member.name}
                  className={`w-5 h-5 rounded-full text-[10px] font-semibold flex items-center justify-center ring-2 ring-surface dark:ring-night-slate ${getSealAccentClass(
                    member.accentToken,
                  )}`}
                >
                  {member.sealChar}
                </span>
              ))}
            </div>
            <div className="flex items-center gap-1 text-[11px] text-muted dark:text-ink-mist whitespace-nowrap">
              <span className={`w-2 h-2 rounded-full ${syncDotClass}`} />
              <span className="hidden 2xl:inline">
                {cloud.mode === 'personal-drive' && cloud.personalDrive.connected
                  ? '個人雲端硬碟'
                  : cloud.connected
                    ? cloud.activeTabCount > 1
                      ? `${cloud.activeTabCount} 分頁同步`
                      : APP_COPY.cloudModal.connectedBadge
                    : APP_COPY.cloudModal.disconnectedBadge}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Contextual Sub-Bar: Brush / Highlighter / Eraser OR Text / Node Color Swatches & Color Wheel */}
      {showDrawingSubBar && (
        <div
          key={`subbar-${activeTool}`}
          data-drawing-subbar={activeTool}
          className="pointer-events-auto max-w-full flex flex-wrap items-center justify-center gap-2 px-3.5 py-1.5 rounded-2xl sm:rounded-full bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-line dark:border-night-line shadow-nodes-pill"
        >
          {activeTool === 'brush' && (
            <>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <span className="text-[11px] text-muted dark:text-ink-mist pr-0.5">畫筆顏色</span>
                {INK_TEXT_COLORS.map((color) => {
                  const isPicked = colorsMatch(brushColor, color.hex);
                  return (
                    <button
                      key={color.id}
                      type="button"
                      onClick={() => onChangeBrushColor(color.hex)}
                      title={color.name}
                      aria-label={`畫筆顏色：${color.name}`}
                      style={{ backgroundColor: color.hex }}
                      className={`w-5 h-5 rounded-full transition-transform duration-150 ${
                        isPicked
                          ? 'ring-2 ring-offset-2 ring-rootStroke ring-offset-surface dark:ring-offset-night-slate scale-105'
                          : 'border border-borderStrong hover:opacity-85'
                      }`}
                    />
                  );
                })}
                <ColorWheelPickerPill
                  value={colorStringToHexInput(brushColor, '#221F1D')}
                  isCustomActive={isCustomBrushColor}
                  displayHex={brushColor.toUpperCase()}
                  title="開啟畫筆自訂調色盤"
                  ariaLabel="自訂畫筆顏色調色盤"
                  pickerTestKey="brush"
                  onChange={onChangeBrushColor}
                />
              </div>

              <span
                aria-hidden="true"
                className="hidden sm:block w-px h-4 bg-line dark:bg-night-line"
              />

              <div className="flex items-center gap-1">
                {BRUSH_SIZE_OPTIONS.map((opt) => {
                  const isPicked = brushSize === opt.size;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => onChangeBrushSize(opt.size)}
                      className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                        isPicked
                          ? 'bg-ink text-surface dark:bg-rootStroke dark:text-night-ink'
                          : 'text-muted dark:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {activeTool === 'highlighter' && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
              <span className="text-[11px] text-muted dark:text-ink-mist">螢光色調</span>
              {HIGHLIGHTER_COLORS.map((color) => {
                const isPicked = colorsMatch(highlighterColor, color.hex);
                return (
                  <button
                    key={color.id}
                    type="button"
                    onClick={() => onChangeHighlighterColor(color.hex)}
                    title={color.name}
                    aria-label={color.name}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs border ${
                      isPicked
                        ? 'border-rootStroke bg-rootFill/60 dark:bg-night-elevated text-ink dark:text-ink-paper-light font-medium'
                        : 'border-line dark:border-night-border text-muted dark:text-ink-mist hover:border-borderStrong'
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded-full ${color.swatchClass} border border-borderStrong`}
                    />
                    <span className="hidden sm:inline">{color.name}</span>
                  </button>
                );
              })}
              <ColorWheelPickerPill
                value={colorStringToHexInput(highlighterColor, '#F7E38C')}
                isCustomActive={isCustomHighlighterColor}
                displayHex={colorStringToHexInput(highlighterColor, '#F7E38C').toUpperCase()}
                title="開啟螢光筆自訂調色盤"
                ariaLabel="自訂螢光筆顏色調色盤"
                pickerTestKey="highlighter"
                onChange={(hex) => onChangeHighlighterColor(hexToHighlighterRgba(hex, 0.52))}
              />
            </div>
          )}

          {activeTool === 'eraser' && (
            <span className="text-xs text-muted dark:text-ink-mist px-1">
              按住並滑過畫筆或螢光筆跡即可局部擦除
            </span>
          )}

          {strokeCount > 0 && (
            <>
              <span
                aria-hidden="true"
                className="w-px h-4 bg-line dark:bg-night-line"
              />
              <button
                type="button"
                onClick={onClearStrokes}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs text-danger dark:text-danger-soft hover:bg-danger/10 transition-colors duration-150 tactile-press"
              >
                <Trash2 className="w-3 h-3" />
                {toolsCopy.clearInk}
              </button>
            </>
          )}
        </div>
      )}

      {showTextColorSubBar && (
        <div
          key="subbar-text-color"
          data-text-color-subbar="true"
          className="pointer-events-auto max-w-full flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 px-3.5 py-1.5 rounded-2xl sm:rounded-full bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-line dark:border-night-line shadow-nodes-pill"
        >
          <span className="text-[11px] text-muted dark:text-ink-mist">
            {selectedCount > 1
              ? `批次調整 ${selectedCount} 個節點字色`
              : selectedNode
                ? '節點文字色'
                : '預設文字色'}
          </span>
          {INK_TEXT_COLORS.map((color) => {
            const isPicked = colorsMatch(activeTextColor, color.hex);
            return (
              <button
                key={color.id}
                type="button"
                data-text-color-swatch={color.id}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onChangeTextColor(color.hex)}
                title={color.name}
                aria-label={`文字顏色：${color.name}`}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs border transition-colors duration-150 ${
                  isPicked
                    ? 'border-rootStroke bg-rootFill/60 dark:bg-night-elevated text-ink dark:text-ink-paper-light font-medium'
                    : 'border-transparent hover:bg-paper dark:hover:bg-night-elevated text-muted dark:text-ink-mist'
                }`}
              >
                <span
                  style={{ backgroundColor: color.hex }}
                  className="w-3.5 h-3.5 rounded-full border border-borderStrong shrink-0"
                />
                <span className="hidden lg:inline">{color.name}</span>
              </button>
            );
          })}
          <span aria-hidden="true" className="hidden sm:block w-px h-4 bg-line dark:bg-night-line" />
          <ColorWheelPickerPill
            value={colorStringToHexInput(activeTextColor, '#221F1D')}
            isCustomActive={isCustomTextColor}
            displayHex={activeTextColor.toUpperCase()}
            title="開啟文字自訂調色盤"
            ariaLabel="自訂文字顏色調色盤"
            pickerTestKey="text"
            onChange={onChangeTextColor}
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setActiveColorTray('none')}
            aria-label="關閉文字色盤"
            title="關閉"
            className="w-6 h-6 rounded-full inline-flex items-center justify-center text-muted hover:text-ink dark:hover:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated transition-colors duration-150"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {showNodeColorSubBar && (
        <div
          key="subbar-node-color"
          data-node-color-subbar="true"
          className="pointer-events-auto max-w-full flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 px-3.5 py-1.5 rounded-2xl sm:rounded-full bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-line dark:border-night-line shadow-nodes-pill"
        >
          <span className="text-[11px] text-muted dark:text-ink-mist">
            {selectedCount > 1
              ? `批次調整 ${selectedCount} 個節點底色`
              : selectedNode
                ? '節點底色'
                : '預設節點底色'}
          </span>
          {NODE_CARD_COLORS.map((color) => {
            const isDefault = color.hex === '';
            const isPicked = isDefault
              ? !activeNodeColor
              : colorsMatch(activeNodeColor, color.hex);

            if (isDefault) {
              return (
                <button
                  key={color.id}
                  type="button"
                  data-node-color-swatch={color.id}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onChangeNodeColor('')}
                  title="恢復預設節點底色"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs border transition-colors duration-150 ${
                    isPicked
                      ? 'border-rootStroke bg-rootFill/60 dark:bg-night-elevated text-ink dark:text-ink-paper-light font-medium'
                      : 'border-line dark:border-night-border hover:bg-paper dark:hover:bg-night-elevated text-muted dark:text-ink-mist'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-surface dark:bg-night-slate border border-rootStroke/80 shrink-0" />
                  <span>{color.name}</span>
                </button>
              );
            }

            return (
              <button
                key={color.id}
                type="button"
                data-node-color-swatch={color.id}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onChangeNodeColor(color.hex)}
                title={`節點底色：${color.name}`}
                aria-label={`節點底色：${color.name}`}
                style={{ backgroundColor: color.hex }}
                className={`w-5 h-5 rounded-full transition-transform duration-150 shrink-0 ${
                  isPicked
                    ? 'ring-2 ring-offset-2 ring-rootStroke ring-offset-surface dark:ring-offset-night-slate scale-105'
                    : 'border border-borderStrong hover:opacity-85'
                }`}
              />
            );
          })}
          <span aria-hidden="true" className="hidden sm:block w-px h-4 bg-line dark:bg-night-line" />
          <ColorWheelPickerPill
            value={colorStringToHexInput(
              activeNodeColor || (selectedNode?.isRoot ? '#FCF0CE' : '#FFFFFF'),
              '#FCF0CE',
            )}
            isCustomActive={isCustomNodeColor}
            displayHex={activeNodeColor || undefined}
            title="開啟節點底色自訂調色盤"
            ariaLabel="自訂節點底色調色盤"
            pickerTestKey="node"
            onChange={onChangeNodeColor}
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setActiveColorTray('none')}
            aria-label="關閉節點色盤"
            title="關閉"
            className="w-6 h-6 rounded-full inline-flex items-center justify-center text-muted hover:text-ink dark:hover:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated transition-colors duration-150"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Marquee Selection Hint Banner */}
      {activeTool === 'marquee' && !connectStatusText && (
        <div
          key="marquee-status-banner"
          className="pointer-events-auto max-w-[92vw] flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-surface/95 dark:bg-night-slate/95 border border-rootStroke/60 shadow-nodes-pill text-xs text-ink dark:text-ink-paper-light"
        >
          <BoxSelect className="w-3.5 h-3.5 text-gold-deep dark:text-rootStroke shrink-0" />
          <span>
            於畫布上拖曳拉框即可複選多個節點（選取模式按住 Shift 拖曳亦可）
          </span>
        </div>
      )}

      {/* Multi-Select Bulk Action Sub-Bar (Copy / Paste / Delete / Clear — desktop + iPad friendly) */}
      {showMultiSelectSubBar && (
        <div
          key="subbar-multi-select"
          data-multiselect-bar="true"
          className="pointer-events-auto max-w-[94vw] flex flex-wrap items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-surface/95 dark:bg-night-slate/95 backdrop-blur-md border border-rootStroke/60 shadow-nodes-card text-xs"
        >
          <span className="font-medium text-ink dark:text-ink-paper-light px-1">
            已複選{' '}
            <span className="font-mono tabular-nums text-gold-deep dark:text-rootStroke">
              {selectedCount}
            </span>{' '}
            個節點
          </span>
          <span aria-hidden="true" className="w-px h-4 bg-line dark:bg-night-line" />
          {onCopySelected && (
            <button
              type="button"
              onClick={onCopySelected}
              title="複製選取節點 (Ctrl+C)"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-ink dark:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated transition-colors duration-150 tactile-press"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>複製</span>
            </button>
          )}
          {onPasteClipboard && canPaste && (
            <button
              type="button"
              onClick={onPasteClipboard}
              title="貼上節點 (Ctrl+V)"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-ink dark:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated transition-colors duration-150 tactile-press"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>貼上</span>
            </button>
          )}
          {onDeleteSelected && (
            <button
              type="button"
              onClick={onDeleteSelected}
              title="刪除選取節點 (Delete)"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-danger dark:text-danger-soft hover:bg-danger/10 transition-colors duration-150 tactile-press"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>刪除</span>
            </button>
          )}
          {onClearSelection && (
            <button
              type="button"
              onClick={onClearSelection}
              aria-label="取消複選"
              title="取消複選 (Esc)"
              className="w-6 h-6 rounded-full inline-flex items-center justify-center text-muted hover:text-ink dark:hover:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated transition-colors duration-150"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Connect Mode Status Banner stacked cleanly beneath toolbar/sub-bar */}
      {connectStatusText && (
        <div
          key="connect-status-banner"
          className="pointer-events-auto max-w-[92vw] flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-blueStroke text-surface shadow-nodes-card text-xs sm:text-sm"
        >
          <Link2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate font-medium">{connectStatusText}</span>
          {onCancelConnect && (
            <button
              type="button"
              onClick={onCancelConnect}
              aria-label="結束關聯線模式"
              className="ml-0.5 w-5 h-5 rounded-full bg-surface/20 hover:bg-surface/35 flex items-center justify-center transition-colors duration-150 tactile-press shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </header>
  );
};

export default MindMapToolbar;
