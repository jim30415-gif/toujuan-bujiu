import React from 'react';
import type { RoomIconKey } from '../types';

export interface NodesLogoMarkProps {
  readonly className?: string;
}

/**
 * Geometric 4-branch node icon from the Nodes design language.
 */
export const NodesLogoMark: React.FC<NodesLogoMarkProps> = ({ className = 'w-[18px] h-[18px]' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    aria-hidden="true"
    className={className}
  >
    <line x1="6.5" y1="6.5" x2="12" y2="12" />
    <line x1="17.5" y1="6.5" x2="12" y2="12" />
    <line x1="6.5" y1="17.5" x2="12" y2="12" />
    <line x1="17.5" y1="17.5" x2="12" y2="12" />
    <circle cx="5.5" cy="5.5" r="2.2" className="fill-paper dark:fill-night-ink" />
    <circle cx="18.5" cy="5.5" r="2.2" className="fill-paper dark:fill-night-ink" />
    <circle cx="5.5" cy="18.5" r="2.2" className="fill-paper dark:fill-night-ink" />
    <circle cx="18.5" cy="18.5" r="2.2" className="fill-paper dark:fill-night-ink" />
    <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
  </svg>
);

export interface RoomIconGlyphProps {
  readonly iconKey?: RoomIconKey;
  readonly className?: string;
}

/**
 * Renders one of the 6 geometric room icons from Nodes_科目白板.html.
 */
export const RoomIconGlyph: React.FC<RoomIconGlyphProps> = ({
  iconKey = 'nodes',
  className = 'w-[15px] h-[15px]',
}) => {
  switch (iconKey) {
    case 'book':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={className}
        >
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
        </svg>
      );
    case 'layers':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={className}
        >
          <polygon points="12 2 2 7 12 12 22 7 12 2" />
          <polyline points="2 17 12 22 22 17" />
          <polyline points="2 12 12 17 22 12" />
        </svg>
      );
    case 'diamond':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinejoin="round"
          aria-hidden="true"
          className={className}
        >
          <path d="M12 3l9 9-9 9-9-9z" />
          <circle cx="12" cy="12" r="2.2" />
        </svg>
      );
    case 'orbit':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          aria-hidden="true"
          className={className}
        >
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case 'grid':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinejoin="round"
          aria-hidden="true"
          className={className}
        >
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case 'nodes':
    default:
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          aria-hidden="true"
          className={className}
        >
          <line x1="6.5" y1="6.5" x2="12" y2="12" />
          <line x1="17.5" y1="6.5" x2="12" y2="12" />
          <line x1="6.5" y1="17.5" x2="12" y2="12" />
          <line x1="17.5" y1="17.5" x2="12" y2="12" />
          <circle cx="5.5" cy="5.5" r="2" />
          <circle cx="18.5" cy="5.5" r="2" />
          <circle cx="5.5" cy="18.5" r="2" />
          <circle cx="18.5" cy="18.5" r="2" />
          <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
        </svg>
      );
  }
};
