import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  GitFork,
  KeyRound,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { APP_COPY, SAMPLE_PDF_PRESETS } from '../data/mockData';
import type { PdfImportOutcome } from '../hooks/usePdfMindMap';
import type { CloudSyncState, MindMapNode, SubjectMindMap } from '../types';

export interface PdfImportModalProps {
  readonly isOpen: boolean;
  readonly isImporting: boolean;
  readonly cloud?: CloudSyncState;
  readonly onSaveAiConfig?: (patch: {
    readonly aiApiKey: string;
    readonly aiApiBaseUrl: string;
    readonly aiModel: string;
  }) => void;
  readonly onClose: () => void;
  readonly onImportFile: (file: File) => Promise<PdfImportOutcome>;
  readonly onImportSample: (rawText: string, title: string) => Promise<PdfImportOutcome>;
  readonly onApplyMindMap: (generated: SubjectMindMap, sourceTitle: string) => void;
}

export const PdfImportModal: React.FC<PdfImportModalProps> = ({
  isOpen,
  isImporting,
  cloud,
  onSaveAiConfig,
  onClose,
  onImportFile,
  onImportSample,
  onApplyMindMap,
}) => {
  const [previewOutcome, setPreviewOutcome] = useState<PdfImportOutcome | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isDragOver, setIsDragOver] = useState(false);

  const activeAiKey = cloud?.aiApiKey || cloud?.geminiApiKey || '';
  const [aiKeyDraft, setAiKeyDraft] = useState<string>(activeAiKey);
  const [aiBaseUrlDraft, setAiBaseUrlDraft] = useState<string>(cloud?.aiApiBaseUrl ?? '');
  const [aiModelDraft, setAiModelDraft] = useState<string>(cloud?.aiModel ?? '');
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [showKeyText, setShowKeyText] = useState(false);
  const [keySavedBadge, setKeySavedBadge] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const keySavedTimerRef = useRef<number | null>(null);

  const aiReady = Boolean(
    cloud?.aiBackendConfigured || activeAiKey.trim() || cloud?.aiApiBaseUrl?.trim(),
  );

  useEffect(() => {
    if (!isOpen) return;
    setPreviewOutcome(null);
    setSourceLabel('');
    setErrorMsg('');
    setIsDragOver(false);
    setShowKeyInput(false);
    setKeySavedBadge(false);
  }, [isOpen]);

  useEffect(() => {
    setAiKeyDraft(activeAiKey);
    setAiBaseUrlDraft(cloud?.aiApiBaseUrl ?? '');
    setAiModelDraft(cloud?.aiModel ?? '');
  }, [activeAiKey, cloud?.aiApiBaseUrl, cloud?.aiModel]);

  useEffect(() => {
    return () => {
      if (keySavedTimerRef.current !== null) {
        window.clearTimeout(keySavedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isImporting) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isImporting, onClose]);

  const previewMap = previewOutcome?.mindMap ?? null;

  const outlinePreview = useMemo(() => {
    if (!previewMap) return null;
    const root = previewMap.nodes.find((n) => n.isRoot) ?? previewMap.nodes[0];
    if (!root) return null;
    const branches = previewMap.nodes.filter((n) => n.parentId === root.id);
    const childMap = new Map<string, MindMapNode[]>();
    previewMap.nodes.forEach((n) => {
      if (!n.parentId || n.parentId === root.id) return;
      const list = childMap.get(n.parentId) ?? [];
      list.push(n);
      childMap.set(n.parentId, list);
    });
    return { root, branches, childMap };
  }, [previewMap]);

  const processPdfFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setErrorMsg('請上傳副檔名為 .pdf 的講義或文獻檔案。');
      return;
    }
    setErrorMsg('');
    setSourceLabel(file.name);
    try {
      const outcome = await onImportFile(file);
      setPreviewOutcome(outcome);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : '解析 PDF 檔案時發生問題，請確認檔案未加密或檢查 AI API 設定。';
      setErrorMsg(message);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processPdfFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (isImporting) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processPdfFile(file);
    }
  };

  const handlePickSample = async (presetId: string) => {
    const preset = SAMPLE_PDF_PRESETS.find((item) => item.id === presetId);
    if (!preset || isImporting) return;
    setErrorMsg('');
    setSourceLabel(preset.filename);
    try {
      const outcome = await onImportSample(preset.rawText, preset.title);
      setPreviewOutcome(outcome);
    } catch {
      setErrorMsg('生成範例心智圖時發生異常，請稍後再試。');
    }
  };

  const handleSaveKeyQuick = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSaveAiConfig?.({
      aiApiKey: aiKeyDraft.trim(),
      aiApiBaseUrl: aiBaseUrlDraft.trim(),
      aiModel: aiModelDraft.trim(),
    });
    setKeySavedBadge(true);
    setShowKeyInput(false);
    if (keySavedTimerRef.current !== null) {
      window.clearTimeout(keySavedTimerRef.current);
    }
    keySavedTimerRef.current = window.setTimeout(() => {
      setKeySavedBadge(false);
      keySavedTimerRef.current = null;
    }, 2000);
  };

  const handleApply = () => {
    if (!previewMap) return;
    onApplyMindMap(previewMap, sourceLabel || outlinePreview?.root.text || '文獻脈絡');
    onClose();
  };

  const copy = APP_COPY.mindMapScene.pdfImportModal;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="pdf-import-backdrop"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-deep/45 dark:bg-night-ink/70 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
          onClick={() => {
            if (!isImporting) onClose();
          }}
        >
          <motion.div
            key="pdf-import-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pdf-import-modal-title"
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl bg-xuan-elevated dark:bg-night-slate border border-bamboo-deep/25 dark:border-bamboo-mid/30 shadow-xuan-float text-ink-deep dark:text-ink-paper-light"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-bamboo-deep/15 dark:border-bamboo-mid/20">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 w-9 h-9 rounded-full bg-gold-radiant/15 border border-gold-radiant/40 flex items-center justify-center text-gold-deep dark:text-gold-radiant shrink-0">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div>
                  <h2
                    id="pdf-import-modal-title"
                    className="font-kaiti text-lg font-semibold tracking-wide"
                  >
                    {copy.title}
                  </h2>
                  <p className="text-xs text-ink-wash dark:text-ink-mist mt-0.5 leading-relaxed">
                    {copy.subtitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isImporting}
                onClick={onClose}
                aria-label="關閉視窗"
                className="w-8 h-8 rounded-full flex items-center justify-center text-ink-wash dark:text-ink-mist hover:bg-xuan-warm dark:hover:bg-night-elevated disabled:opacity-40 transition-colors duration-150 tactile-press shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Universal AI API Inline Config */}
              {!isImporting && (
                <div
                  className={`rounded-xl p-3.5 border text-xs space-y-2.5 ${
                    aiReady
                      ? 'bg-pine-jade/10 dark:bg-pine-jade/15 border-pine-jade/30'
                      : 'bg-xuan-warm/65 dark:bg-night-elevated/70 border-gold-radiant/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 font-medium text-ink-deep dark:text-ink-paper-light">
                      <Sparkles
                        className={`w-3.5 h-3.5 ${
                          aiReady
                            ? 'text-pine-jade dark:text-highlight-celadon'
                            : 'text-gold-deep dark:text-gold-radiant'
                        }`}
                      />
                      {aiReady
                        ? `AI API 已就緒${cloud?.aiModel ? `（${cloud.aiModel}）` : ''}`
                        : '尚未設定 AI API（目前為本機 PDF 文字解析）'}
                    </span>

                    {onSaveAiConfig && (
                      <button
                        type="button"
                        onClick={() => setShowKeyInput((prev) => !prev)}
                        className="text-[11px] font-medium text-mineral-cyan dark:text-mineral-cyan-soft hover:underline"
                      >
                        {keySavedBadge
                          ? '已儲存'
                          : aiReady
                            ? showKeyInput
                              ? '收合設定'
                              : '變更 AI API'
                            : showKeyInput
                              ? '收合'
                              : '設定 AI API'}
                      </button>
                    )}
                  </div>

                  {(!aiReady || showKeyInput) && onSaveAiConfig && (
                    <form onSubmit={handleSaveKeyQuick} className="space-y-2 pt-0.5">
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <KeyRound className="w-3.5 h-3.5 text-ink-mist absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type={showKeyText ? 'text' : 'password'}
                            value={aiKeyDraft}
                            onChange={(e) => setAiKeyDraft(e.target.value)}
                            placeholder="填入任意 AI API Key（OpenAI / Gemini / Claude / OpenRouter⋯）"
                            className="w-full min-h-[38px] pl-8 pr-10 py-1 rounded-lg bg-xuan-elevated dark:bg-night-slate text-base sm:text-xs font-mono text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist border border-ink-deep/15 dark:border-ink-paper-light/15 focus:border-gold-radiant focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowKeyText((prev) => !prev)}
                            aria-label={showKeyText ? '隱藏金鑰' : '顯示金鑰'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-mist hover:text-ink-deep dark:hover:text-ink-paper-light"
                          >
                            {showKeyText ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        <button
                          type="submit"
                          className="shrink-0 inline-flex items-center gap-1 min-h-[38px] px-3 py-1 rounded-lg bg-ink-deep dark:bg-gold-radiant text-xuan-elevated dark:text-night-ink text-xs font-medium hover:opacity-90 transition-opacity duration-150 tactile-press"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>儲存</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="url"
                          value={aiBaseUrlDraft}
                          onChange={(e) => setAiBaseUrlDraft(e.target.value)}
                          placeholder="API 網址（選填，留空自動判斷）"
                          className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-xuan-elevated dark:bg-night-slate text-base sm:text-xs font-mono text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist border border-ink-deep/15 dark:border-ink-paper-light/15 focus:border-gold-radiant focus:outline-none"
                        />
                        <input
                          type="text"
                          value={aiModelDraft}
                          onChange={(e) => setAiModelDraft(e.target.value)}
                          placeholder="模型名稱（選填，例：gpt-4o-mini）"
                          className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-xuan-elevated dark:bg-night-slate text-base sm:text-xs font-mono text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist border border-ink-deep/15 dark:border-ink-paper-light/15 focus:border-gold-radiant focus:outline-none"
                        />
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Synthesizing loading state */}
              {isImporting ? (
                <div className="py-12 flex flex-col items-center justify-center text-center gap-4">
                  <div className="w-14 h-14 rounded-full bg-xuan-warm dark:bg-night-elevated border border-gold-radiant/45 flex items-center justify-center shadow-xuan-whisper">
                    <Loader2 className="w-6 h-6 text-gold-deep dark:text-gold-radiant animate-spin" />
                  </div>
                  <div className="space-y-1">
                    <p className="font-kaiti text-lg text-ink-deep dark:text-ink-paper-light">
                      {aiReady
                        ? 'AI 正在研讀 PDF 並生成心智圖脈絡⋯'
                        : copy.generatingLabel}
                    </p>
                    {sourceLabel && (
                      <p className="text-xs text-ink-mist font-mono truncate max-w-xs mx-auto">
                        {sourceLabel}
                      </p>
                    )}
                  </div>
                </div>
              ) : previewOutcome && previewMap && outlinePreview ? (
                /* Generated Mind Map Preview */
                <div className="space-y-4">
                  <div className="rounded-xl p-4 bg-xuan-paper dark:bg-night-elevated border border-gold-radiant/35 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] tracking-wide font-medium border ${
                            previewOutcome.source === 'gemini-ai'
                              ? 'bg-pine-jade/15 border-pine-jade/30 text-pine-jade dark:text-highlight-celadon'
                              : previewOutcome.source === 'local-pdfjs'
                                ? 'bg-mineral-cyan/10 border-mineral-cyan/30 text-mineral-cyan dark:text-mineral-cyan-soft'
                                : 'bg-gold-radiant/15 border-gold-radiant/35 text-gold-deep dark:text-gold-radiant'
                          }`}
                        >
                          {previewOutcome.source === 'gemini-ai'
                            ? 'Gemini 2.5 Flash AI 解析完成'
                            : previewOutcome.source === 'local-pdfjs'
                              ? '本機 PDF 文字結構解析（設定 Gemini Key 可升級多模態 AI 解析）'
                              : '內建講義範例大綱'}
                        </span>
                        <h3 className="font-kaiti text-xl font-semibold text-ink-deep dark:text-ink-paper-light mt-1.5">
                          {outlinePreview.root.text}
                        </h3>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-xuan-warm dark:bg-night-slate border border-bamboo-deep/25 text-ink-deep dark:text-ink-paper-light font-mono tabular-nums">
                          {previewMap.nodes.length} 節點
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-cinnabar/10 border border-cinnabar/25 text-cinnabar dark:text-cinnabar-soft font-mono tabular-nums">
                          <GitFork className="w-3 h-3" />
                          {previewMap.relations.length} 條關聯線
                        </span>
                      </div>
                    </div>

                    {/* Preview of generated branches */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                      {outlinePreview.branches.map((branch) => {
                        const subPoints = outlinePreview.childMap.get(branch.id) ?? [];
                        return (
                          <div
                            key={branch.id}
                            className="rounded-lg p-2.5 bg-xuan-elevated dark:bg-night-slate border border-bamboo-deep/20 dark:border-bamboo-mid/20"
                          >
                            <p className="font-kaiti text-sm font-semibold text-ink-deep dark:text-ink-paper-light">
                              {branch.text}
                            </p>
                            {subPoints.length > 0 && (
                              <ul className="mt-1.5 space-y-0.5">
                                {subPoints.map((pt) => (
                                  <li
                                    key={pt.id}
                                    className="font-kaiti text-xs text-ink-wash dark:text-ink-mist truncate"
                                  >
                                    · {pt.text}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {previewMap.relations.length > 0 && (
                      <div className="pt-2 border-t border-bamboo-deep/15 dark:border-bamboo-mid/15 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-ink-mist">跨分支關聯：</span>
                        {previewMap.relations.map((rel) => (
                          <span
                            key={rel.id}
                            className="font-kaiti text-xs px-2 py-0.5 rounded-full bg-xuan-elevated dark:bg-night-slate border border-cinnabar/30 text-cinnabar dark:text-cinnabar-soft"
                          >
                            {rel.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <p className="text-xs text-ink-mist">
                    套用後將以四向均勻散開構圖呈現在目前白板（可用工具列「復原」鍵回到原本畫布）。
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewOutcome(null);
                        setErrorMsg('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm text-ink-wash dark:text-ink-mist hover:bg-xuan-warm dark:hover:bg-night-elevated transition-colors duration-150 tactile-press"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      重新選擇文獻
                    </button>
                    <button
                      type="button"
                      onClick={handleApply}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-kaiti text-base font-medium bg-ink-deep text-xuan-elevated dark:bg-gold-radiant dark:text-night-ink hover:opacity-90 shadow-xuan-whisper transition-opacity duration-150 tactile-press"
                    >
                      <Sparkles className="w-4 h-4" />
                      {copy.applyBtn}
                    </button>
                  </div>
                </div>
              ) : (
                /* Source Selection State */
                <>
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragOver(true);
                    }}
                    onDragLeave={() => setIsDragOver(false)}
                    onDrop={handleDrop}
                    className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors duration-150 ${
                      isDragOver
                        ? 'border-gold-radiant bg-gold-radiant/10'
                        : 'border-bamboo-deep/35 dark:border-bamboo-mid/35 bg-xuan-paper/75 dark:bg-night-elevated/55 hover:border-gold-radiant'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <div className="flex flex-col items-center gap-2.5">
                      <span className="w-11 h-11 rounded-full bg-xuan-warm dark:bg-night-slate border border-bamboo-deep/25 flex items-center justify-center text-bamboo-deep dark:text-bamboo-light">
                        <FileUp className="w-5 h-5" />
                      </span>
                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-4 py-1.5 rounded-full bg-ink-deep text-xuan-elevated dark:bg-gold-radiant dark:text-night-ink text-sm font-medium hover:opacity-90 transition-opacity duration-150 tactile-press"
                        >
                          {copy.uploadCta}
                        </button>
                        <p className="text-xs text-ink-mist">
                          {aiReady
                            ? '將以 Gemini 2.5 Flash 多模態引擎完整辨識 PDF 內文、表格與圖示'
                            : '支援拖曳本機 PDF 講義、論文或筆記檔案至此'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {errorMsg && (
                    <p
                      role="alert"
                      className="text-xs text-cinnabar dark:text-cinnabar-soft bg-cinnabar/10 border border-cinnabar/25 rounded-lg px-3 py-2 leading-relaxed"
                    >
                      {errorMsg}
                    </p>
                  )}

                  {/* Built-in Sample PDF Presets */}
                  <div className="space-y-2.5">
                    <p className="text-xs font-medium tracking-wider text-ink-wash dark:text-ink-mist">
                      {copy.orTrySample}
                    </p>
                    <div className="space-y-2">
                      {SAMPLE_PDF_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => void handlePickSample(preset.id)}
                          className="w-full text-left flex items-center justify-between gap-3 rounded-xl px-4 py-3 bg-xuan-paper/80 dark:bg-night-elevated/65 border border-bamboo-deep/20 dark:border-bamboo-mid/25 hover:border-gold-radiant dark:hover:border-gold-radiant transition-colors duration-150 tactile-press"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-9 h-9 rounded-lg bg-cinnabar/10 border border-cinnabar/20 text-cinnabar dark:text-cinnabar-soft flex items-center justify-center shrink-0">
                              <FileText className="w-4 h-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="font-kaiti text-base font-medium text-ink-deep dark:text-ink-paper-light truncate">
                                {preset.title}
                              </p>
                              <p className="text-xs text-ink-mist truncate font-mono">
                                {preset.filename} · {preset.pages} 頁
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-medium text-gold-deep dark:text-gold-radiant whitespace-nowrap px-2.5 py-1 rounded-full bg-gold-radiant/15">
                            一鍵生成
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default PdfImportModal;
