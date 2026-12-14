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
} from '../data/mockData';
import type {
  CloudSyncState,
  CollaboratorPresence,
  MindMapNode,
  MindMapTool,
} from '../types';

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
  const [textColorTrayOpen, setTextColorTrayOpen] = useState(false);

  const activeFontSize = selectedNode?.fontSize ?? defaultFontSize;
  const activeTextColor = selectedNode?.textColor ?? defaultTextColor;

  const activeTextColorMeta = useMemo(
    () =>
      INK_TEXT_COLORS.find((item) => item.hex === activeTextColor) ?? INK_TEXT_COLORS[0],
    [activeTextColor],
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
    setTextColorTrayOpen(false);
    onChangeTool(tool);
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
  const showTextColorSubBar = !showDrawingSubBar && textColorTrayOpen;
  const showMultiSelectSubBar =
    !showDrawingSubBar && !showTextColorSubBar && !connectStatusText && selectedCount >= 2;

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
      {/* Main Floating Xuan-Paper Glass Calligraphy Toolbar */}
      <div className="pointer-events-auto max-w-full bg-xuan-elevated/95 dark:bg-night-slate/95 backdrop-blur-md border border-bamboo-deep/20 dark:border-bamboo-mid/25 shadow-xuan-whisper rounded-2xl px-2 py-1.5">
        <div
          data-mindmap-toolbar-inner="true"
          className="flex flex-wrap items-center justify-center gap-x-1 lg:gap-x-1.5 gap-y-1.5"
        >
          {/* 1. Back button + Subject Title */}
          <div className="flex items-center gap-1 lg:gap-1.5 shrink-0 pr-0.5">
            <button
              type="button"
              onClick={onBackToGroup}
              title={`${APP_COPY.mindMapScene.backToIslands}（${groupName}）`}
              aria-label={APP_COPY.mindMapScene.backToIslands}
              className="inline-flex items-center gap-1 lg:gap-1.5 px-2 lg:px-2.5 py-1.5 rounded-xl text-xs sm:text-sm font-medium text-ink-deep dark:text-ink-paper-light bg-xuan-warm/80 dark:bg-night-elevated hover:bg-bamboo-light/55 dark:hover:bg-bamboo-bark/45 border border-bamboo-deep/20 dark:border-bamboo-mid/25 transition-colors duration-150 tactile-press shrink-0"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline font-kaiti">
                {APP_COPY.mindMapScene.backToIslands}
              </span>
            </button>

            <div className="flex flex-col justify-center px-1 lg:px-1.5 max-w-[84px] sm:max-w-[104px] lg:max-w-[152px]">
              <span className="font-kaiti text-sm sm:text-base font-semibold text-ink-deep dark:text-ink-paper-light truncate leading-tight">
                {subjectName}
              </span>
              <span className="text-[10px] text-ink-mist truncate leading-tight hidden lg:block">
                {groupName}
              </span>
            </div>
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-6 bg-bamboo-deep/15 dark:bg-bamboo-mid/20 shrink-0"
          />

          {/* 2. Mode Selector (select, marquee, brush, highlighter, eraser, connect) */}
          <div
            role="toolbar"
            aria-label="繪圖與節點工具列"
            className="flex items-center gap-0.5 bg-xuan-paper/80 dark:bg-night-elevated/80 p-0.5 rounded-xl border border-bamboo-deep/15 dark:border-bamboo-mid/20 shrink-0"
          >
            {modeItems.map((item) => {
              const isActive = activeTool === item.id;
              const shortLabel = item.label.slice(0, 2);
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isActive}
                  title={item.label}
                  onClick={() => handleToolSelect(item.id)}
                  className={`inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-lg text-xs font-medium shrink-0 ${
                    isActive
                      ? item.id === 'connect'
                        ? 'bg-mineral-cyan text-xuan-elevated shadow-sm'
                        : 'bg-ink-deep text-xuan-elevated dark:bg-gold-radiant dark:text-night-ink shadow-sm'
                      : 'text-ink-wash dark:text-ink-paper-light/80 hover:bg-xuan-warm dark:hover:bg-night-slate'
                  }`}
                >
                  {item.icon}
                  <span className="hidden xl:inline 2xl:hidden">{shortLabel}</span>
                  <span className="hidden 2xl:inline">{item.label}</span>
                </button>
              );
            })}
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-6 bg-bamboo-deep/15 dark:bg-bamboo-mid/20 shrink-0"
          />

          {/* 3. Typography Controls: Font Size (A- / px / A+) + Ink Text Color Swatch Toggle */}
          <div className="flex items-center gap-1 shrink-0">
            <div className="flex items-center rounded-xl bg-xuan-paper/80 dark:bg-night-elevated/80 border border-bamboo-deep/15 dark:border-bamboo-mid/20 p-0.5">
              <button
                type="button"
                disabled={!canDecreaseFont}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleDecreaseFont}
                title="縮小字級"
                aria-label="縮小字級"
                className="px-1.5 py-1 rounded-lg text-xs font-kaiti font-semibold text-ink-deep dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-slate disabled:opacity-35"
              >
                A-
              </button>
              <span
                title={selectedNode ? '目前選取節點字級' : '新節點預設字級'}
                className="px-0.5 lg:px-1 text-[11px] font-mono tabular-nums text-ink-wash dark:text-ink-mist min-w-[24px] lg:min-w-[28px] text-center"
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
                className="px-1.5 py-1 rounded-lg text-xs font-kaiti font-semibold text-ink-deep dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-slate disabled:opacity-35"
              >
                A+
              </button>
            </div>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setTextColorTrayOpen((prev) => !prev)}
              aria-expanded={showTextColorSubBar}
              title={`字體墨色：${activeTextColorMeta.name}`}
              className={`inline-flex items-center gap-1.5 px-1.5 lg:px-2 py-1.5 rounded-xl border text-xs shrink-0 ${
                showTextColorSubBar
                  ? 'border-gold-radiant bg-xuan-warm dark:bg-night-elevated text-ink-deep dark:text-ink-paper-light'
                  : 'border-bamboo-deep/20 dark:border-bamboo-mid/25 bg-xuan-paper/80 dark:bg-night-elevated/80 text-ink-wash dark:text-ink-paper-light hover:border-bamboo-deep/45'
              }`}
            >
              <span
                className={`w-3.5 h-3.5 rounded-full border border-bamboo-deep/35 dark:border-xuan-elevated/40 ${activeTextColorMeta.swatchClass}`}
              />
              <span className="hidden 2xl:inline font-kaiti">{activeTextColorMeta.name}</span>
            </button>
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-6 bg-bamboo-deep/15 dark:bg-bamboo-mid/20 shrink-0"
          />

          {/* 4. Add Core Root Node + Insert Image + AI PDF Import + Export PDF */}
          <div className="flex items-center gap-1 shrink-0">
            {onAddCoreNode && (
              <button
                type="button"
                onClick={onAddCoreNode}
                title="新增核心點（獨立初始節點）"
                aria-label="新增核心點"
                className="inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-xl text-xs font-medium text-ink-deep dark:text-ink-paper-light bg-xuan-warm/80 dark:bg-night-elevated hover:bg-bamboo-light/55 dark:hover:bg-bamboo-bark/45 border border-gold-radiant/45 transition-colors duration-150 tactile-press shrink-0"
              >
                <PlusCircle className="w-4 h-4 text-gold-deep dark:text-gold-radiant shrink-0" />
                <span className="hidden xl:inline font-kaiti">核心點</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenInsertImage}
              title={toolsCopy.addImage}
              className="inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-xl text-xs font-medium text-ink-deep dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-elevated border border-transparent hover:border-bamboo-deep/20 transition-colors duration-150 tactile-press shrink-0"
            >
              <ImagePlus className="w-4 h-4 text-bamboo-deep dark:text-bamboo-light shrink-0" />
              <span className="hidden xl:inline">{toolsCopy.addImage}</span>
            </button>

            <button
              type="button"
              onClick={onOpenPdfImport}
              title={toolsCopy.importPdf}
              className="inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-xl text-xs font-medium text-gold-deep dark:text-gold-glow bg-gold-radiant/15 hover:bg-gold-radiant/25 border border-gold-radiant/35 transition-colors duration-150 tactile-press shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline lg:hidden font-kaiti">AI</span>
              <span className="hidden lg:inline xl:hidden font-kaiti">AI PDF</span>
              <span className="hidden xl:inline">{toolsCopy.importPdf}</span>
            </button>

            <button
              type="button"
              disabled={isExportingPdf}
              onClick={onExportPdf}
              title={toolsCopy.exportPdf}
              className="inline-flex items-center gap-1 px-1.5 lg:px-2 py-1.5 rounded-xl text-xs font-medium text-ink-deep dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-elevated border border-bamboo-deep/20 dark:border-bamboo-mid/25 disabled:opacity-55 transition-colors duration-150 tactile-press shrink-0"
            >
              {isExportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-gold-deep dark:text-gold-radiant shrink-0" />
              ) : (
                <FileDown className="w-3.5 h-3.5 text-cinnabar dark:text-cinnabar-soft shrink-0" />
              )}
              <span className="hidden xl:inline">{toolsCopy.exportPdf}</span>
            </button>
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-6 bg-bamboo-deep/15 dark:bg-bamboo-mid/20 shrink-0"
          />

          {/* 5. Undo & Zoom Controls */}
          <div className="flex items-center gap-0.5 lg:gap-1 shrink-0">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title={`${toolsCopy.undo} (Ctrl+Z)`}
              aria-label={toolsCopy.undo}
              className="p-1.5 rounded-xl text-ink-deep dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-elevated disabled:opacity-35"
            >
              <Undo2 className="w-4 h-4" />
            </button>

            <div className="flex items-center rounded-xl bg-xuan-paper/80 dark:bg-night-elevated/80 border border-bamboo-deep/15 dark:border-bamboo-mid/20 p-0.5">
              <button
                type="button"
                onClick={onZoomOut}
                title="縮小畫布"
                aria-label="縮小畫布"
                className="p-1 rounded-lg text-ink-wash dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-slate"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onResetView}
                title="重設為 100% 並置中"
                className="px-0.5 lg:px-1 py-0.5 text-[11px] font-mono tabular-nums text-ink-deep dark:text-ink-paper-light hover:text-gold-deep dark:hover:text-gold-radiant min-w-[36px] lg:min-w-[40px]"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={onZoomIn}
                title="放大畫布"
                aria-label="放大畫布"
                className="p-1 rounded-lg text-ink-wash dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-slate"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onResetView}
              title={toolsCopy.recenter}
              aria-label={toolsCopy.recenter}
              className="p-1.5 rounded-xl text-ink-wash dark:text-ink-mist hover:text-ink-deep dark:hover:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-elevated"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-6 bg-bamboo-deep/15 dark:bg-bamboo-mid/20 shrink-0"
          />

          {/* 6. Live Collaborators & Cloud Sync Indicator Pill */}
          <div
            data-toolbar-collaborators="true"
            title={
              cloud.connected
                ? `${cloud.providerName} · ${APP_COPY.cloudModal.connectedBadge}`
                : APP_COPY.cloudModal.disconnectedBadge
            }
            className="hidden lg:flex items-center gap-1.5 px-2 py-1 rounded-full bg-xuan-paper/85 dark:bg-night-elevated/85 border border-bamboo-deep/20 dark:border-bamboo-mid/25 shrink-0"
          >
            <div className="flex items-center -space-x-1.5">
              {members.slice(0, 3).map((member) => (
                <span
                  key={member.id}
                  title={member.name}
                  className={`w-5 h-5 rounded-full font-kaiti text-[10px] font-semibold flex items-center justify-center ring-2 ring-xuan-elevated dark:ring-night-slate ${getSealAccentClass(
                    member.accentToken,
                  )}`}
                >
                  {member.sealChar}
                </span>
              ))}
            </div>
            <div className="flex items-center gap-1 text-[11px] text-ink-wash dark:text-ink-mist whitespace-nowrap">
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

      {/* Contextual Sub-Bar: Brush / Highlighter / Eraser OR Ink Text Color Swatches */}
      {showDrawingSubBar && (
        <div
          key={`subbar-${activeTool}`}
          className="pointer-events-auto max-w-full flex flex-wrap items-center justify-center gap-2.5 px-3.5 py-1.5 rounded-full bg-xuan-elevated/95 dark:bg-night-slate/95 backdrop-blur-md border border-bamboo-deep/20 dark:border-bamboo-mid/25 shadow-xuan-whisper"
        >
          {activeTool === 'brush' && (
            <>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-ink-mist pr-0.5">墨色</span>
                {INK_TEXT_COLORS.map((color) => {
                  const isPicked = brushColor === color.hex;
                  return (
                    <button
                      key={color.id}
                      type="button"
                      onClick={() => onChangeBrushColor(color.hex)}
                      title={color.name}
                      aria-label={`毛筆墨色：${color.name}`}
                      className={`w-5 h-5 rounded-full ${color.swatchClass} ${
                        isPicked
                          ? 'ring-2 ring-offset-2 ring-gold-radiant ring-offset-xuan-elevated dark:ring-offset-night-slate'
                          : 'border border-bamboo-deep/30 hover:opacity-85'
                      }`}
                    />
                  );
                })}
              </div>

              <span
                aria-hidden="true"
                className="w-px h-4 bg-bamboo-deep/20 dark:bg-bamboo-mid/20"
              />

              <div className="flex items-center gap-1">
                {BRUSH_SIZE_OPTIONS.map((opt) => {
                  const isPicked = brushSize === opt.size;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => onChangeBrushSize(opt.size)}
                      className={`px-2 py-0.5 rounded-full text-xs font-kaiti ${
                        isPicked
                          ? 'bg-ink-deep text-xuan-elevated dark:bg-gold-radiant dark:text-night-ink'
                          : 'text-ink-wash dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-elevated'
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
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-ink-mist">螢光色調</span>
              {HIGHLIGHTER_COLORS.map((color) => {
                const isPicked = highlighterColor === color.hex;
                return (
                  <button
                    key={color.id}
                    type="button"
                    onClick={() => onChangeHighlighterColor(color.hex)}
                    title={color.name}
                    aria-label={color.name}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs border ${
                      isPicked
                        ? 'border-gold-radiant bg-xuan-warm dark:bg-night-elevated text-ink-deep dark:text-ink-paper-light font-medium'
                        : 'border-bamboo-deep/20 text-ink-wash dark:text-ink-mist hover:border-bamboo-deep/45'
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded-full ${color.swatchClass} border border-bamboo-deep/25`}
                    />
                    <span className="hidden sm:inline">{color.name}</span>
                  </button>
                );
              })}
            </div>
          )}

          {activeTool === 'eraser' && (
            <span className="text-xs text-ink-wash dark:text-ink-mist px-1">
              按住並滑過毛筆或螢光筆跡即可局部擦除
            </span>
          )}

          {strokeCount > 0 && (
            <>
              <span
                aria-hidden="true"
                className="w-px h-4 bg-bamboo-deep/20 dark:bg-bamboo-mid/20"
              />
              <button
                type="button"
                onClick={onClearStrokes}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs text-cinnabar dark:text-cinnabar-soft hover:bg-cinnabar/10 transition-colors duration-150 tactile-press"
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
          className="pointer-events-auto max-w-full flex flex-wrap items-center justify-center gap-2 px-3.5 py-1.5 rounded-full bg-xuan-elevated/95 dark:bg-night-slate/95 backdrop-blur-md border border-bamboo-deep/20 dark:border-bamboo-mid/25 shadow-xuan-whisper"
        >
          <span className="text-[11px] text-ink-mist">
            {selectedCount > 1
              ? `批次調整 ${selectedCount} 個節點墨色`
              : selectedNode
                ? '節點墨色'
                : '預設墨色'}
          </span>
          {INK_TEXT_COLORS.map((color) => {
            const isPicked = activeTextColor === color.hex;
            return (
              <button
                key={color.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChangeTextColor(color.hex);
                  setTextColorTrayOpen(false);
                }}
                title={color.name}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs border ${
                  isPicked
                    ? 'border-gold-radiant bg-xuan-warm dark:bg-night-elevated text-ink-deep dark:text-ink-paper-light font-medium'
                    : 'border-transparent hover:bg-xuan-paper dark:hover:bg-night-elevated text-ink-wash dark:text-ink-mist'
                }`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded-full ${color.swatchClass} border border-bamboo-deep/30`}
                />
                <span className="font-kaiti hidden md:inline">{color.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Marquee Selection Hint Banner */}
      {activeTool === 'marquee' && !connectStatusText && (
        <div
          key="marquee-status-banner"
          className="pointer-events-auto max-w-[92vw] flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-xuan-elevated/95 dark:bg-night-slate/95 border border-gold-radiant/45 shadow-xuan-whisper text-xs text-ink-deep dark:text-ink-paper-light"
        >
          <BoxSelect className="w-3.5 h-3.5 text-gold-deep dark:text-gold-radiant shrink-0" />
          <span className="font-kaiti tracking-wide">
            於畫布上拖曳拉框即可複選多個節點（選取模式按住 Shift 拖曳亦可）
          </span>
        </div>
      )}

      {/* Multi-Select Bulk Action Sub-Bar (Copy / Paste / Delete / Clear — desktop + iPad friendly) */}
      {showMultiSelectSubBar && (
        <div
          key="subbar-multi-select"
          data-multiselect-bar="true"
          className="pointer-events-auto max-w-[94vw] flex flex-wrap items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-xuan-elevated/95 dark:bg-night-slate/95 backdrop-blur-md border border-gold-radiant/45 shadow-xuan-float text-xs"
        >
          <span className="font-kaiti font-medium text-ink-deep dark:text-ink-paper-light px-1">
            已複選{' '}
            <span className="font-mono tabular-nums text-gold-deep dark:text-gold-radiant">
              {selectedCount}
            </span>{' '}
            個節點
          </span>
          <span aria-hidden="true" className="w-px h-4 bg-bamboo-deep/20 dark:bg-bamboo-mid/20" />
          {onCopySelected && (
            <button
              type="button"
              onClick={onCopySelected}
              title="複製選取節點 (Ctrl+C)"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-ink-deep dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-elevated transition-colors duration-150 tactile-press"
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
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-ink-deep dark:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-elevated transition-colors duration-150 tactile-press"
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
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-cinnabar dark:text-cinnabar-soft hover:bg-cinnabar/10 transition-colors duration-150 tactile-press"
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
              className="w-6 h-6 rounded-full inline-flex items-center justify-center text-ink-mist hover:text-ink-deep dark:hover:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-elevated transition-colors duration-150"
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
          className="pointer-events-auto max-w-[92vw] flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-mineral-cyan text-xuan-elevated shadow-xuan-float text-xs sm:text-sm"
        >
          <Link2 className="w-3.5 h-3.5 shrink-0" />
          <span className="font-kaiti tracking-wide truncate">{connectStatusText}</span>
          {onCancelConnect && (
            <button
              type="button"
              onClick={onCancelConnect}
              aria-label="結束關聯線模式"
              className="ml-0.5 w-5 h-5 rounded-full bg-xuan-elevated/20 hover:bg-xuan-elevated/35 flex items-center justify-center transition-colors duration-150 tactile-press shrink-0"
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
