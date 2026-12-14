import React from 'react';
import { REALISTIC_INKSTONE_BRUSH_URL } from '../assets/v2';

export interface InkstoneOrnamentProps {
  readonly darkMode: boolean;
  readonly onToggleDarkMode: () => void;
  readonly className?: string;
}

export const InkstoneOrnament: React.FC<InkstoneOrnamentProps> = ({
  darkMode,
  onToggleDarkMode,
  className = '',
}) => {
  return (
    <button
      type="button"
      onClick={onToggleDarkMode}
      aria-label={darkMode ? '切換宣紙日讀模式' : '切換松煙夜讀模式'}
      aria-pressed={darkMode}
      className={`group relative inline-flex items-center justify-center min-w-[76px] min-h-[60px] p-1 rounded-2xl inkstone-trigger focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-radiant/70 cursor-pointer ${className}`}
    >
      {/* Hand-painted Shuimo Ink-Wash Inkstone & Resting Brush (blends natively on Xuan paper & dark study mode) */}
      <img
        src={REALISTIC_INKSTONE_BRUSH_URL}
        alt=""
        aria-hidden="true"
        draggable={false}
        loading="eager"
        className="relative z-10 w-[96px] sm:w-[114px] lg:w-[126px] h-auto object-contain mix-blend-multiply dark:mix-blend-normal dark:invert dark:brightness-90 dark:contrast-95 select-none pointer-events-none"
      />
    </button>
  );
};

export default InkstoneOrnament;
