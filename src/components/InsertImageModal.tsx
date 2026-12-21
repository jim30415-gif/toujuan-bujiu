import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ImagePlus, Link2, Upload, X } from 'lucide-react';
import { APP_COPY } from '../data/mockData';

export interface InsertImageModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onInsertImage: (payload: {
    readonly src: string;
    readonly caption: string;
    readonly width: number;
    readonly height: number;
  }) => void;
}

const DEFAULT_FRAME_WIDTH = 244;
const DEFAULT_FRAME_HEIGHT = 180;

function computeBalancedDimensions(naturalW: number, naturalH: number): {
  readonly width: number;
  readonly height: number;
} {
  if (!naturalW || !naturalH) {
    return { width: DEFAULT_FRAME_WIDTH, height: DEFAULT_FRAME_HEIGHT };
  }
  const ratio = naturalH / naturalW;
  const width = DEFAULT_FRAME_WIDTH;
  const height = Math.round(Math.max(124, Math.min(310, width * ratio)));
  return { width, height };
}

function isSupportedImageUrl(url: string): boolean {
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/')
  );
}

export const InsertImageModal: React.FC<InsertImageModalProps> = ({
  isOpen,
  onClose,
  onInsertImage,
}) => {
  const [selectedSrc, setSelectedSrc] = useState<string>('');
  const [urlDraft, setUrlDraft] = useState<string>('');
  const [caption, setCaption] = useState<string>('');
  const [dimensions, setDimensions] = useState<{ readonly width: number; readonly height: number }>({
    width: DEFAULT_FRAME_WIDTH,
    height: DEFAULT_FRAME_HEIGHT,
  });
  const [errorMsg, setErrorMsg] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedSrc('');
    setUrlDraft('');
    setCaption('');
    setDimensions({ width: DEFAULT_FRAME_WIDTH, height: DEFAULT_FRAME_HEIGHT });
    setErrorMsg('');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const probeImageDimensions = (src: string, onLoadError?: () => void) => {
    const img = new Image();
    img.onload = () => {
      setDimensions(computeBalancedDimensions(img.naturalWidth, img.naturalHeight));
    };
    img.onerror = () => {
      onLoadError?.();
    };
    img.src = src;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('請選擇 PNG、JPG、WebP 或 GIF 格式的圖片檔案。');
      return;
    }
    setErrorMsg('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const dataUrl = reader.result;
      setSelectedSrc(dataUrl);
      setUrlDraft('');
      if (!caption.trim()) {
        setCaption(file.name.replace(/\.[^.]+$/, ''));
      }
      probeImageDimensions(dataUrl);
    };
    reader.onerror = () => {
      setErrorMsg('讀取本機圖片失敗，請重新選擇。');
    };
    reader.readAsDataURL(file);
  };

  const handleApplyImageUrl = () => {
    const trimmed = urlDraft.trim();
    if (!trimmed) return;
    if (!isSupportedImageUrl(trimmed)) {
      setErrorMsg('請輸入以 https:// 或 http:// 開頭的圖片網址。');
      return;
    }
    setErrorMsg('');
    setSelectedSrc(trimmed);
    probeImageDimensions(trimmed, () => {
      setErrorMsg('無法預覽此圖片網址，請確認連結有效且允許跨來源存取。');
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedSrc = selectedSrc || (isSupportedImageUrl(urlDraft) ? urlDraft.trim() : '');
    if (!resolvedSrc) return;
    onInsertImage({
      src: resolvedSrc,
      caption: caption.trim(),
      width: dimensions.width,
      height: dimensions.height,
    });
    onClose();
  };

  const copy = APP_COPY.mindMapScene.imageModal;
  const canSubmit = Boolean(selectedSrc || isSupportedImageUrl(urlDraft));

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="insert-image-backdrop"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/30 dark:bg-night-ink/75 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          onClick={onClose}
        >
          <motion.div
            key="insert-image-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="insert-image-modal-title"
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-[24px] bg-surface dark:bg-night-slate border border-line dark:border-night-line shadow-nodes-modal text-ink dark:text-ink-paper-light"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-line dark:border-night-line">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-full bg-paper dark:bg-night-elevated border border-line dark:border-night-border flex items-center justify-center text-ink dark:text-rootStroke">
                  <ImagePlus className="w-4 h-4" />
                </span>
                <h2
                  id="insert-image-modal-title"
                  className="text-base font-bold tracking-tight"
                >
                  {copy.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="關閉視窗"
                className="w-8 h-8 rounded-full flex items-center justify-center text-muted dark:text-ink-mist hover:bg-paper dark:hover:bg-night-elevated transition-colors duration-150 tactile-press"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {/* Local upload zone */}
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-borderStrong dark:border-night-border bg-paper/80 dark:bg-night-elevated/60 hover:border-rootStroke dark:hover:border-rootStroke px-4 py-6 transition-colors duration-150 tactile-press"
                >
                  <span className="w-10 h-10 rounded-full bg-surface dark:bg-night-slate border border-line dark:border-night-border flex items-center justify-center text-ink dark:text-ink-paper-light shadow-sm">
                    <Upload className="w-4 h-4" />
                  </span>
                  <span className="text-sm font-semibold text-ink dark:text-ink-paper-light">
                    {copy.uploadLabel}
                  </span>
                  <span className="text-xs text-muted dark:text-ink-mist">
                    自動保留原始比例，加入後可拖曳縮放並與節點建立關聯線
                  </span>
                </button>
              </div>

              {/* Optional Image URL input */}
              <div className="space-y-1.5">
                <label
                  htmlFor="canvas-image-url"
                  className="block text-xs font-medium text-muted dark:text-ink-mist"
                >
                  {copy.galleryTitle}
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Link2 className="w-3.5 h-3.5 text-muted dark:text-ink-mist absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="canvas-image-url"
                      type="url"
                      value={urlDraft}
                      onChange={(e) => {
                        setUrlDraft(e.target.value);
                        if (errorMsg) setErrorMsg('');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleApplyImageUrl();
                        }
                      }}
                      placeholder="https://example.com/diagram.png"
                      className="w-full rounded-xl pl-8 pr-3 py-2 text-sm font-mono bg-paper dark:bg-night-elevated border border-line dark:border-night-border text-ink dark:text-ink-paper-light placeholder:text-muted-soft focus:outline-none focus:border-ink dark:focus:border-rootStroke"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyImageUrl}
                    disabled={!urlDraft.trim()}
                    className="shrink-0 px-3 py-2 rounded-xl text-xs font-medium bg-paper dark:bg-night-elevated border border-line dark:border-night-border text-ink dark:text-ink-paper-light hover:border-borderStrong dark:hover:border-rootStroke disabled:opacity-40 transition-colors duration-150 tactile-press"
                  >
                    預覽
                  </button>
                </div>
              </div>

              {errorMsg && (
                <p
                  role="alert"
                  className="text-xs text-danger dark:text-danger-soft bg-danger/10 rounded-xl px-3 py-2"
                >
                  {errorMsg}
                </p>
              )}

              {/* Live Nodes Card Preview */}
              {selectedSrc && (
                <div className="flex flex-col items-center py-1">
                  <div className="rounded-2xl bg-paper dark:bg-night-elevated border border-line dark:border-night-border shadow-canvas-frame p-2.5 max-w-[244px]">
                    <div className="w-[204px] h-[132px] overflow-hidden rounded-xl border border-line/70 dark:border-night-line bg-surface dark:bg-night-ink">
                      <img
                        src={selectedSrc}
                        alt={caption || '圖片預覽'}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <p className="mt-1.5 text-xs text-center text-muted dark:text-ink-mist truncate">
                      {caption.trim() || '（留空將顯示未命名圖片）'}
                    </p>
                  </div>
                </div>
              )}

              {/* Caption field */}
              <div className="space-y-1.5">
                <label
                  htmlFor="canvas-image-caption"
                  className="block text-xs font-medium text-muted dark:text-ink-mist"
                >
                  {copy.captionLabel}
                </label>
                <input
                  id="canvas-image-caption"
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder={copy.captionPlaceholder}
                  className="w-full text-sm rounded-xl px-3.5 py-2.5 bg-paper dark:bg-night-elevated border border-line dark:border-night-border text-ink dark:text-ink-paper-light placeholder:text-muted-soft focus:outline-none focus:border-ink dark:focus:border-rootStroke"
                />
              </div>

              {/* Footer actions */}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-full text-sm font-medium text-muted dark:text-ink-mist hover:bg-paper dark:hover:bg-night-elevated transition-colors duration-150 tactile-press"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="px-5 py-2 rounded-full text-sm font-semibold bg-ink text-surface dark:bg-rootStroke dark:text-night-ink hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity duration-150 shadow-nodes-primary tactile-press"
                >
                  {copy.insertBtn}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default InsertImageModal;
