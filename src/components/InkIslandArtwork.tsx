import React, { useId } from 'react';
import { ISLAND_ART_URLS } from '../assets/v2';

export interface InkIslandArtworkProps {
  readonly variantIndex: number;
  readonly className?: string;
  readonly size?: 'sm' | 'md' | 'lg';
  readonly showMist?: boolean;
  readonly highlighted?: boolean;
}

interface IslandVariantRecipe {
  readonly artIndex: number;
  readonly flipX: boolean;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly mistShiftX: number;
  readonly mistToneOpacity: number;
  readonly peakAuraOffset: number;
}

/**
 * Maps all 15 named Shuimo islands (0..14) cleanly across the 7 museum-grade
 * Image-1-matched alpha-matted Shuimo artworks:
 * - Variants 0..6 map 1-to-1 across all 7 unique artworks aligned with each poem motif
 * - Variants 7..13 apply natural mirroring + subtle scale/aspect & mist variations
 * - Variant 14 renders a grand panoramic five-peak composition with layered mountain atmosphere
 */
const VARIANT_RECIPES: readonly IslandVariantRecipe[] = [
  // 0: 松亭雲崖 (Octagonal pavilion + pine + arched bridge + pagoda + twin waterfalls)
  { artIndex: 0, flipX: false, scaleX: 1.0, scaleY: 1.0, mistShiftX: 0, mistToneOpacity: 0.72, peakAuraOffset: 0 },
  // 1: 飛瀑疊嶂 (Tall peak cascade + cliff roots)
  { artIndex: 6, flipX: false, scaleX: 1.0, scaleY: 1.03, mistShiftX: -6, mistToneOpacity: 0.78, peakAuraOffset: 4 },
  // 2: 竹篁幽舍 (Bamboo grove + scholar study cottage + stone bridge)
  { artIndex: 1, flipX: false, scaleX: 1.01, scaleY: 0.99, mistShiftX: 5, mistToneOpacity: 0.68, peakAuraOffset: -3 },
  // 3: 七層文塔 (Stepped pagoda + soaring cranes + pine cliff)
  { artIndex: 2, flipX: false, scaleX: 0.96, scaleY: 1.05, mistShiftX: -4, mistToneOpacity: 0.74, peakAuraOffset: 2 },
  // 4: 虹橋溪嶼 (Twin floating islets connected by suspension bridge + pavilion)
  { artIndex: 5, flipX: false, scaleX: 1.07, scaleY: 0.94, mistShiftX: 2, mistToneOpacity: 0.76, peakAuraOffset: -5 },
  // 5: 寒梅孤峰 (Moon gate + flowering winter plum tree + cloud ring)
  { artIndex: 3, flipX: false, scaleX: 1.0, scaleY: 1.01, mistShiftX: 6, mistToneOpacity: 0.7, peakAuraOffset: 3 },
  // 6: 藏書飛閣 (Grand lakeside pavilion + lotus pond + weeping willow + waterfall)
  { artIndex: 4, flipX: false, scaleX: 1.02, scaleY: 1.0, mistShiftX: -5, mistToneOpacity: 0.76, peakAuraOffset: -2 },

  // 7..13: Natural mirrored counterparts + subtle scale/aspect & atmospheric mist variance
  // 7: 鶴棲仙坪
  { artIndex: 2, flipX: true, scaleX: 1.0, scaleY: 1.02, mistShiftX: 6, mistToneOpacity: 0.72, peakAuraOffset: -4 },
  // 8: 千階雲梯
  { artIndex: 6, flipX: true, scaleX: 0.98, scaleY: 1.02, mistShiftX: -5, mistToneOpacity: 0.75, peakAuraOffset: 5 },
  // 9: 荷風水榭
  { artIndex: 4, flipX: true, scaleX: 1.04, scaleY: 0.98, mistShiftX: 4, mistToneOpacity: 0.7, peakAuraOffset: -3 },
  // 10: 丹桂圓門
  { artIndex: 3, flipX: true, scaleX: 0.99, scaleY: 1.0, mistShiftX: -6, mistToneOpacity: 0.68, peakAuraOffset: 2 },
  // 11: 觀星古臺
  { artIndex: 0, flipX: true, scaleX: 1.03, scaleY: 1.01, mistShiftX: 5, mistToneOpacity: 0.76, peakAuraOffset: -4 },
  // 12: 雙峰連棧
  { artIndex: 5, flipX: true, scaleX: 1.06, scaleY: 0.95, mistShiftX: -3, mistToneOpacity: 0.78, peakAuraOffset: 3 },
  // 13: 柳岸扁舟
  { artIndex: 1, flipX: true, scaleX: 1.02, scaleY: 1.0, mistShiftX: 4, mistToneOpacity: 0.72, peakAuraOffset: -2 },

  // 14: 墨韻筆架 (Grand sweeping multi-peak panorama)
  { artIndex: 5, flipX: false, scaleX: 1.09, scaleY: 0.97, mistShiftX: 0, mistToneOpacity: 0.82, peakAuraOffset: 6 },
];

const SIZE_CLASS_MAP: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-20 h-16',
  md: 'w-48 h-40',
  lg: 'w-60 h-48',
};

export const InkIslandArtwork: React.FC<InkIslandArtworkProps> = ({
  variantIndex,
  className,
  size,
  showMist = true,
  highlighted = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const safeIdx = ((variantIndex % VARIANT_RECIPES.length) + VARIANT_RECIPES.length) % VARIANT_RECIPES.length;
  const recipe = VARIANT_RECIPES[safeIdx];
  const artSrc = ISLAND_ART_URLS[recipe.artIndex % ISLAND_ART_URLS.length];

  const mistGradId = `${uid}-mist`;
  const ribbonGradId = `${uid}-ribbon`;
  const farInkGradId = `${uid}-far-ink`;

  const sizeClass = className ?? (size ? SIZE_CLASS_MAP[size] : 'w-full aspect-[6/5]');
  const imageTransform = `scale(${recipe.flipX ? -recipe.scaleX : recipe.scaleX}, ${recipe.scaleY})`;

  return (
    <div
      className={`relative flex items-center justify-center select-none pointer-events-none ${sizeClass}`}
      aria-hidden="true"
    >
      {/* Faint distant ink-wash sky atmosphere & delicate drifting base mist wisps */}
      {showMist && (
        <svg
          viewBox="0 0 240 200"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="absolute inset-0 w-full h-full overflow-visible"
        >
          <defs>
            <radialGradient id={farInkGradId} cx="50%" cy="46%" r="50%">
              <stop
                offset="0%"
                style={{ stopColor: 'var(--ink-mist)' }}
                stopOpacity={highlighted ? '0.18' : '0.11'}
              />
              <stop offset="68%" style={{ stopColor: 'var(--ink-mist)' }} stopOpacity="0.03" />
              <stop offset="100%" style={{ stopColor: 'var(--xuan-paper)' }} stopOpacity="0" />
            </radialGradient>

            <radialGradient id={mistGradId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" style={{ stopColor: 'var(--xuan-elevated)' }} stopOpacity="0.88" />
              <stop offset="56%" style={{ stopColor: 'var(--xuan-paper)' }} stopOpacity="0.46" />
              <stop offset="100%" style={{ stopColor: 'var(--xuan-paper)' }} stopOpacity="0" />
            </radialGradient>

            <linearGradient id={ribbonGradId} x1="0" y1="0.5" x2="1" y2="0.5">
              <stop offset="0%" style={{ stopColor: 'var(--xuan-elevated)' }} stopOpacity="0" />
              <stop offset="28%" style={{ stopColor: 'var(--xuan-elevated)' }} stopOpacity="0.72" />
              <stop offset="72%" style={{ stopColor: 'var(--xuan-paper)' }} stopOpacity="0.62" />
              <stop offset="100%" style={{ stopColor: 'var(--xuan-elevated)' }} stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Subtle ink-wash mountain atmosphere halo behind island silhouette (NO gold!) */}
          <ellipse
            cx={120 + recipe.peakAuraOffset}
            cy="92"
            rx="94"
            ry="66"
            fill={`url(#${farInkGradId})`}
          />

          {/* Delicate drifting base cloud mist wisps hugging the lower crag */}
          <g className="animate-cloud-drift" opacity={recipe.mistToneOpacity}>
            <ellipse
              cx={120 + recipe.mistShiftX}
              cy="168"
              rx="82"
              ry="20"
              fill={`url(#${mistGradId})`}
            />
            <path
              d={`M${24 + recipe.mistShiftX} 156 Q${66 + recipe.mistShiftX} 147 ${110 + recipe.mistShiftX} 155 T${190 + recipe.mistShiftX} 152 T${220 + recipe.mistShiftX} 158 Q${186 + recipe.mistShiftX} 168 ${138 + recipe.mistShiftX} 165 T${56 + recipe.mistShiftX} 166 Z`}
              fill={`url(#${ribbonGradId})`}
            />
            <path
              d={`M${46 + recipe.mistShiftX} 171 Q${98 + recipe.mistShiftX} 164 ${146 + recipe.mistShiftX} 170 T${202 + recipe.mistShiftX} 167`}
              stroke="var(--ink-mist)"
              strokeWidth="1.05"
              strokeLinecap="round"
              opacity="0.24"
            />
          </g>
        </svg>
      )}

      {/* Museum-grade hand-painted Shuimo Floating Island artwork (Image 1 aesthetic) */}
      <img
        src={artSrc}
        alt=""
        draggable={false}
        loading="eager"
        style={{ transform: imageTransform }}
        className={[
          'relative z-10 w-[92%] h-[92%] object-contain shuimo-island-art',
          highlighted ? 'opacity-100' : 'opacity-[0.97]',
        ].join(' ')}
      />
    </div>
  );
};

export default InkIslandArtwork;
