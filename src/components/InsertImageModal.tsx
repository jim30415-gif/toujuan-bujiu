import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ImagePlus, Upload, X } from 'lucide-react';
import { APP_COPY, GALLERY_ARTWORKS } from '../data/mockData';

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

const DEFAULT_FRAME_WIDTH = 236;
const DEFAULT_FRAME_HEIGHT = 176;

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

export const InsertImageModal: React.FC<InsertImageModalProps> = ({
  isOpen,
  onClose,
  onInsertImage,
}) => {
  const [selectedSrc, setSelectedSrc] = useState<string>('');
  const [selectedGalleryId, setSelectedGalleryId] = useState<string | null>(null);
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
    setSelectedGalleryId(null);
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

  const probeImageDimensions = (src: string) => {
    const img = new Image();
    img.onload = () => {
      setDimensions(computeBalancedDimensions(img.naturalWidth, img.naturalHeight));
    };
    img.src = src;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('請選擇 PNG、JPG 或 WebP 格式的圖片檔案。');
      return;
    }
    setErrorMsg('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const dataUrl = reader.result;
      setSelectedSrc(dataUrl);
      setSelectedGalleryId(null);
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

  const handleSelectGallery = (artId: string) => {
    const art = GALLERY_ARTWORKS.find((item) => item.id === artId);
    if (!art) return;
    setErrorMsg('');
    setSelectedGalleryId(art.id);
    setSelectedSrc(art.src);
    setCaption(art.caption);
    probeImageDimensions(art.src);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSrc) return;
    onInsertImage({
      src: selectedSrc,
      caption: caption.trim(),
      width: dimensions.width,
      height: dimensions.height,
    });
    onClose();
  };

  const copy = APP_COPY.mindMapScene.imageModal;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="insert-image-backdrop"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-deep/45 dark:bg-night-ink/70 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
          onClick={onClose}
        >
          <motion.div
            key="insert-image-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="insert-image-modal-title"
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl bg-xuan-elevated dark:bg-night-slate border border-bamboo-deep/25 dark:border-bamboo-mid/30 shadow-xuan-float text-ink-deep dark:text-ink-paper-light"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-bamboo-deep/15 dark:border-bamboo-mid/20">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-full bg-xuan-warm dark:bg-night-elevated border border-bamboo-deep/30 flex items-center justify-center text-bamboo-bark dark:text-gold-radiant">
                  <ImagePlus className="w-4 h-4" />
                </span>
                <h2
                  id="insert-image-modal-title"
                  className="font-kaiti text-lg font-semibold tracking-wide"
                >
                  {copy.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="關閉視窗"
                className="w-8 h-8 rounded-full flex items-center justify-center text-ink-wash dark:text-ink-mist hover:bg-xuan-warm dark:hover:bg-night-elevated transition-colors duration-150 tactile-press"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-5">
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
                  className="w-full flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-bamboo-deep/35 dark:border-bamboo-mid/35 bg-xuan-paper/75 dark:bg-night-elevated/60 hover:border-gold-radiant dark:hover:border-gold-radiant px-4 py-5 transition-colors duration-150 tactile-press"
                >
                  <Upload className="w-5 h-5 text-bamboo-deep dark:text-bamboo-light" />
                  <span className="text-sm font-medium text-ink-deep dark:text-ink-paper-light">
                    {copy.uploadLabel}
                  </span>
                  <span className="text-xs text-ink-mist">
                    自動以傳統畫框裱裝並保留清晰原圖比例
                  </span>
                </button>
              </div>

              {errorMsg && (
                <p className="text-xs text-cinnabar dark:text-cinnabar-soft bg-cinnabar/10 rounded-lg px-3 py-2">
                  {errorMsg}
                </p>
              )}

              {/* Built-in ink-wash gallery */}
              <div className="space-y-2.5">
                <p className="text-xs font-medium tracking-wider text-ink-wash dark:text-ink-mist">
                  {copy.galleryTitle}
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {GALLERY_ARTWORKS.map((art) => {
                    const isPicked = selectedGalleryId === art.id;
                    return (
                      <button
                        key={art.id}
                        type="button"
                        onClick={() => handleSelectGallery(art.id)}
                        className={`group relative text-left rounded-xl p-2 border transition-[border-color,box-shadow,background-color] duration-150 tactile-press ${
                          isPicked
                            ? 'border-gold-radiant bg-xuan-warm/80 dark:bg-night-elevated ring-2 ring-gold-radiant/35'
                            : 'border-bamboo-deep/20 dark:border-bamboo-mid/25 bg-xuan-paper/60 dark:bg-night-elevated/40 hover:border-bamboo-deep/55'
                        }`}
                      >
                        <div className="relative h-24 rounded-md overflow-hidden bg-xuan-warm dark:bg-night-ink border border-bamboo-deep/20">
                          <img
                            src={art.src}
                            alt={art.title}
                            className="w-full h-full object-cover"
                          />
                          {isPicked && (
                            <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-gold-radiant text-night-ink flex items-center justify-center shadow-sm">
                              <Check className="w-3 h-3 stroke-[2.6]" />
                            </span>
                          )}
                        </div>
                        <p className="mt-2 font-kaiti text-sm font-medium text-ink-deep dark:text-ink-paper-light truncate">
                          {art.title}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mounted canvas live preview */}
              {selectedSrc && (
                <div className="flex flex-col items-center py-2">
                  <div className="mounted-canvas-frame rounded-lg p-2.5 pb-2 max-w-[240px]">
                    <div className="w-[190px] h-[126px] overflow-hidden rounded-[2px] border border-bamboo-deep/30 bg-xuan-paper dark:bg-night-ink">
                      <img
                        src={selectedSrc}
                        alt={caption || '預覽畫作'}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <p className="mt-1.5 font-kaiti text-xs text-center text-ink-wash dark:text-bamboo-light truncate">
                      {caption.trim() || '（留空則顯示無題墨畫）'}
                    </p>
                  </div>
                </div>
              )}

              {/* Regular Script caption field */}
              <div className="space-y-1.5">
                <label
                  htmlFor="canvas-image-caption"
                  className="block text-xs font-medium text-ink-wash dark:text-ink-mist"
                >
                  {copy.captionLabel}
                </label>
                <input
                  id="canvas-image-caption"
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder={copy.captionPlaceholder}
                  className="w-full font-kaiti text-base rounded-xl px-3.5 py-2.5 bg-xuan-paper dark:bg-night-elevated border border-bamboo-deep/25 dark:border-bamboo-mid/30 text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist focus:outline-none focus:border-gold-radiant"
                />
              </div>

              {/* Footer actions */}
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-sm text-ink-wash dark:text-ink-mist hover:bg-xuan-warm dark:hover:bg-night-elevated transition-colors duration-150 tactile-press"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={!selectedSrc}
                  className="px-5 py-2 rounded-xl font-kaiti text-base font-medium bg-ink-deep text-xuan-elevated dark:bg-gold-radiant dark:text-night-ink hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity duration-150 shadow-xuan-whisper tactile-press"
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
