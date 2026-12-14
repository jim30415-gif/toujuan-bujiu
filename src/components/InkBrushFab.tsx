import React from 'react';
import { REALISTIC_SMALL_INKBRUSH_URL } from '../assets/v2';
import { APP_COPY, MAX_SUBJECT_ISLANDS } from '../data/mockData';

export interface InkBrushFabProps {
  readonly count: number;
  readonly maxCount?: number;
  readonly onClick: () => void;
}

export const InkBrushFab: React.FC<InkBrushFabProps> = ({
  count,
  maxCount = MAX_SUBJECT_ISLANDS,
  onClick,
}) => {
  const isFull = count >= maxCount;
  const labelText = isFull
    ? APP_COPY.islandScene.maxReachedNotice
    : APP_COPY.islandScene.addSubjectTooltip;

  return (
    <div
      className="fixed z-30 right-6 bottom-6 flex items-center gap-3 pointer-events-none"
      style={{
        right: 'max(1.5rem, env(safe-area-inset-right, 0px))',
        bottom: 'max(1.5rem, env(safe-area-inset-bottom, 0px))',
      }}
    >
      <div className="relative group pointer-events-auto">
        {/* Refined hover/focus calligraphy tooltip (revealed cleanly on fine pointers & keyboard focus) */}
        <span
          role="tooltip"
          className="pointer-events-none absolute right-[calc(100%+0.85rem)] top-1/2 -translate-y-1/2 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-sans tracking-wide bg-xuan-elevated/95 dark:bg-night-slate/95 text-ink-deep dark:text-ink-paper-light border border-bamboo-deep/20 dark:border-bamboo-mid/20 shadow-xuan-whisper opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]"
        >
          {labelText}
        </span>

        {/* Small Realistic Calligraphy Brush FAB (小墨筆) */}
        <button
          type="button"
          onClick={onClick}
          aria-label={`${labelText}（${count}/${maxCount}）`}
          aria-disabled={isFull ? 'true' : undefined}
          className={[
            'relative flex items-center justify-center w-[66px] h-[66px] sm:w-[74px] sm:h-[74px] min-w-[60px] min-h-[60px] rounded-full',
            'bg-xuan-elevated/90 dark:bg-night-slate/95 backdrop-blur-md',
            'border shadow-xuan-float cursor-pointer select-none tactile-press',
            'transition-[transform,border-color,opacity,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mineral-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-xuan-paper dark:focus-visible:ring-offset-night-ink',
            isFull
              ? 'border-ink-mist/35 opacity-80 hover:border-cinnabar/45'
              : 'border-bamboo-deep/25 dark:border-bamboo-mid/30 hover:border-ink-wash/45 hover:bg-xuan-elevated dark:hover:bg-night-elevated',
          ].join(' ')}
        >
          {/* Photorealistic small calligraphy brush with red silk loop & wet black ink tip */}
          <img
            src={REALISTIC_SMALL_INKBRUSH_URL}
            alt=""
            aria-hidden="true"
            draggable={false}
            loading="eager"
            className={[
              'w-[58px] h-[58px] sm:w-[66px] sm:h-[66px] object-contain -mt-1 pointer-events-none select-none realistic-small-brush-art',
              isFull ? 'opacity-65 grayscale-[25%]' : '',
            ].join(' ')}
          />

          {/* Subtle capacity pill tucked neatly on the lower rim */}
          <span
            className={[
              'absolute -bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full',
              'font-mono tabular-nums text-[10px] leading-none tracking-tight',
              'border shadow-xuan-whisper',
              isFull
                ? 'bg-cinnabar/10 dark:bg-cinnabar/20 text-cinnabar border-cinnabar/35'
                : 'bg-xuan-elevated dark:bg-night-elevated text-ink-wash dark:text-ink-paper-light/85 border-bamboo-deep/25 dark:border-bamboo-mid/25',
            ].join(' ')}
          >
            {count}/{maxCount}
          </span>
        </button>
      </div>
    </div>
  );
};

export default InkBrushFab;
