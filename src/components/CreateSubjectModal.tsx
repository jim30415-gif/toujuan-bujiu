import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Sparkles, X } from 'lucide-react';
import { APP_COPY, ISLAND_VARIANTS, MAX_SUBJECT_ISLANDS } from '../data/mockData';
import type { SubjectIsland } from '../types';
import { InkIslandArtwork } from './InkIslandArtwork';

export interface CreateSubjectModalProps {
  readonly open: boolean;
  readonly existingSubjects: readonly SubjectIsland[];
  readonly onClose: () => void;
  readonly onCreate: (name: string, preferredVariant?: number) => void;
}

export const CreateSubjectModal: React.FC<CreateSubjectModalProps> = ({
  open,
  existingSubjects,
  onClose,
  onCreate,
}) => {
  const titleId = useId();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [subjectName, setSubjectName] = useState('');
  const [selectedVariant, setSelectedVariant] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const usedVariants = useMemo(
    () => new Set(existingSubjects.map((s) => s.variantIndex)),
    [existingSubjects],
  );

  const nextAutoVariant = useMemo(() => {
    for (let i = 0; i < MAX_SUBJECT_ISLANDS; i += 1) {
      if (!usedVariants.has(i)) return i;
    }
    return existingSubjects.length % MAX_SUBJECT_ISLANDS;
  }, [usedVariants, existingSubjects.length]);

  const isAtLimit = existingSubjects.length >= MAX_SUBJECT_ISLANDS;
  const activePreviewIndex = selectedVariant ?? nextAutoVariant;
  const activeMeta = ISLAND_VARIANTS[activePreviewIndex] ?? ISLAND_VARIANTS[0];

  // Reset form and focus input immediately when modal opens
  useEffect(() => {
    if (!open) return;
    setSubjectName('');
    setSelectedVariant(null);
    setErrorMsg(null);
    if (!isAtLimit) {
      inputRef.current?.focus();
    }
  }, [open, isAtLimit]);

  // Dismiss modal cleanly on Escape
  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isAtLimit) return;

    const trimmed = subjectName.trim();
    if (!trimmed) {
      setErrorMsg('請先題寫科目名稱，再落墨起島。');
      inputRef.current?.focus();
      return;
    }

    onCreate(trimmed, selectedVariant ?? undefined);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          {/* Soft warm ink backdrop scrim */}
          <motion.div
            key="create-subject-backdrop"
            className="fixed inset-0 bg-night-ink/35 dark:bg-night-ink/65 backdrop-blur-[4px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            onClick={onClose}
          />

          {/* Xuan-paper modal dialog card */}
          <motion.div
            key="create-subject-dialog"
            className="relative z-10 w-full sm:max-w-xl max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-xuan-elevated dark:bg-night-slate border border-bamboo-deep/20 dark:border-bamboo-mid/25 shadow-xuan-float overflow-hidden"
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
            style={{
              paddingBottom: 'env(safe-area-inset-bottom, 0px)',
            }}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-5 sm:px-7 pt-5 pb-4 border-b border-bamboo-deep/15 dark:border-bamboo-mid/15 bg-xuan-warm/50 dark:bg-night-elevated/55">
              <div className="min-w-0">
                <h2
                  id={titleId}
                  className="font-editorial text-lg sm:text-xl font-semibold tracking-tight text-ink-deep dark:text-ink-paper-light truncate"
                >
                  {APP_COPY.islandScene.createSubjectTitle}
                </h2>
                <p className="mt-0.5 text-xs text-ink-wash dark:text-ink-paper-light/70 font-sans flex items-center gap-2">
                  <span>每座空島皆承載獨立正楷心智圖白板</span>
                  <span className="font-mono tabular-nums px-1.5 py-0.5 rounded bg-xuan-paper dark:bg-night-ink border border-bamboo-deep/15 text-ink-wash dark:text-ink-paper-light/80">
                    {existingSubjects.length}/{MAX_SUBJECT_ISLANDS}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="關閉視窗"
                className="flex items-center justify-center w-11 h-11 min-w-[44px] min-h-[44px] -mr-2 rounded-xl text-ink-wash hover:text-ink-deep dark:text-ink-paper-light/70 dark:hover:text-ink-paper-light hover:bg-xuan-warm dark:hover:bg-night-elevated transition-[color,background-color,transform] duration-150 tactile-press"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isAtLimit ? (
              <div className="px-6 py-8 flex flex-col items-center text-center gap-4">
                <div className="w-40 opacity-80">
                  <InkIslandArtwork variantIndex={14} />
                </div>
                <p className="font-kaiti text-base text-ink-deep dark:text-ink-paper-light max-w-sm leading-relaxed">
                  {APP_COPY.islandScene.maxReachedNotice}
                </p>
                <button
                  type="button"
                  onClick={onClose}
                  className="mt-2 px-5 py-2.5 min-h-[44px] rounded-xl font-sans text-sm font-medium bg-ink-deep text-xuan-paper dark:bg-gold-radiant dark:text-night-ink tactile-press transition-[opacity,transform] duration-150 hover:opacity-90"
                >
                  我知道了
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
                <div className="overflow-y-auto overscroll-contain px-5 sm:px-7 py-5 space-y-5">
                  {/* Live Shuimo Island Preview Stage */}
                  <div className="relative rounded-xl border border-bamboo-deep/15 dark:border-bamboo-mid/15 bg-xuan-paper/90 dark:bg-night-ink/80 px-4 py-3.5 flex flex-col sm:flex-row items-center gap-4">
                    <div className="w-36 sm:w-40 shrink-0">
                      <InkIslandArtwork
                        variantIndex={activePreviewIndex}
                        highlighted
                      />
                    </div>
                    <div className="flex-1 min-w-0 text-center sm:text-left">
                      <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-sans bg-xuan-warm dark:bg-night-elevated text-ink-wash dark:text-ink-paper-light/80 border border-bamboo-deep/15">
                        <span className="w-1.5 h-1.5 rounded-full bg-cinnabar" />
                        <span>
                          {selectedVariant === null ? '自動依序配景' : `自選第 ${activePreviewIndex + 1} 景`}
                        </span>
                      </div>
                      <div className="mt-2 font-kaiti text-xl text-ink-deep dark:text-ink-paper-light tracking-wider truncate">
                        {subjectName.trim() || '未題科目名'}
                      </div>
                      <div className="mt-1 font-kaiti text-sm text-mineral-cyan dark:text-mineral-cyan-soft">
                        {activeMeta.poemName} · {activeMeta.motif}
                      </div>
                    </div>
                  </div>

                  {/* Subject Name Input */}
                  <div>
                    <label
                      htmlFor={inputId}
                      className="block text-sm font-sans font-medium text-ink-deep dark:text-ink-paper-light mb-2"
                    >
                      {APP_COPY.islandScene.subjectNameLabel}
                    </label>
                    <input
                      ref={inputRef}
                      id={inputId}
                      type="text"
                      maxLength={24}
                      value={subjectName}
                      onChange={(e) => {
                        setSubjectName(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder={APP_COPY.islandScene.subjectNamePlaceholder}
                      enterKeyHint="done"
                      className="w-full rounded-xl px-4 py-2.5 min-h-[44px] text-base font-kaiti tracking-wide bg-xuan-paper dark:bg-night-ink text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist border border-bamboo-deep/25 dark:border-bamboo-mid/25 focus:bg-xuan-elevated dark:focus:bg-night-elevated focus:border-gold-radiant focus:ring-4 focus:ring-gold-radiant/15 focus:outline-none transition-[border-color,background-color,box-shadow] duration-150"
                    />
                    {errorMsg && (
                      <p role="alert" className="mt-1.5 text-xs font-sans text-cinnabar">
                        {errorMsg}
                      </p>
                    )}
                  </div>

                  {/* 15 Distinct Shuimo Island Variant Selector */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span className="text-sm font-sans font-medium text-ink-deep dark:text-ink-paper-light">
                        {APP_COPY.islandScene.islandStyleLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedVariant(null)}
                        aria-pressed={selectedVariant === null}
                        className={[
                          'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans border transition-[background-color,border-color,color,transform] duration-150 tactile-press',
                          selectedVariant === null
                            ? 'bg-gold-radiant/15 border-gold-radiant text-gold-deep dark:text-gold-glow font-medium'
                            : 'bg-transparent border-bamboo-deep/20 dark:border-bamboo-mid/20 text-ink-wash dark:text-ink-paper-light/75 hover:border-bamboo-deep/45',
                        ].join(' ')}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{APP_COPY.islandScene.autoStyleLabel}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 max-h-52 overflow-y-auto overscroll-contain pr-1 pb-1">
                      {ISLAND_VARIANTS.map((variant) => {
                        const isPicked = selectedVariant === variant.index;
                        const isAutoHighlighted =
                          selectedVariant === null && nextAutoVariant === variant.index;
                        const isUsed = usedVariants.has(variant.index);

                        return (
                          <button
                            key={variant.index}
                            type="button"
                            onClick={() => setSelectedVariant(variant.index)}
                            aria-pressed={isPicked}
                            title={`${variant.poemName}：${variant.motif}`}
                            className={[
                              'relative flex flex-col items-center justify-between rounded-xl px-1.5 pt-2 pb-1.5 border text-center cursor-pointer',
                              'transition-[transform,border-color,background-color] duration-150 tactile-press',
                              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-radiant',
                              isPicked
                                ? 'border-gold-radiant bg-xuan-warm/80 dark:bg-night-elevated ring-2 ring-gold-radiant/25'
                                : isAutoHighlighted
                                  ? 'border-gold-radiant/55 bg-xuan-paper/90 dark:bg-night-ink/90'
                                  : 'border-bamboo-deep/15 dark:border-bamboo-mid/15 bg-xuan-paper/55 dark:bg-night-ink/55 hover:border-bamboo-deep/40 dark:hover:border-bamboo-mid/40',
                            ].join(' ')}
                          >
                            {isPicked && (
                              <span
                                aria-hidden="true"
                                className="absolute top-1 right-1 w-4 h-4 rounded-full bg-gold-radiant text-xuan-elevated dark:text-night-ink flex items-center justify-center"
                              >
                                <Check className="w-2.5 h-2.5" strokeWidth={3} />
                              </span>
                            )}
                            {!isPicked && isUsed && (
                              <span
                                title="此景已浮於本群書院"
                                className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-ink-mist/60"
                              />
                            )}
                            <InkIslandArtwork
                              variantIndex={variant.index}
                              size="sm"
                              showMist={false}
                              className="w-16 h-12"
                            />
                            <span className="mt-1 font-kaiti text-[11px] leading-tight text-ink-deep dark:text-ink-paper-light truncate w-full">
                              {variant.poemName}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Footer Actions */}
                <div className="flex items-center justify-end gap-3 px-5 sm:px-7 py-4 border-t border-bamboo-deep/15 dark:border-bamboo-mid/15 bg-xuan-warm/35 dark:bg-night-elevated/40">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-sans text-ink-wash dark:text-ink-paper-light/80 border border-bamboo-deep/20 dark:border-bamboo-mid/20 hover:bg-xuan-warm dark:hover:bg-night-elevated transition-[background-color,color,transform] duration-150 tactile-press"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 min-h-[44px] rounded-xl text-sm font-sans font-medium tracking-wide bg-ink-deep text-xuan-paper dark:bg-gold-radiant dark:text-night-ink hover:opacity-90 transition-[opacity,transform] duration-150 tactile-press shadow-xuan-whisper"
                  >
                    {APP_COPY.islandScene.createSubjectSubmit}
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default CreateSubjectModal;
