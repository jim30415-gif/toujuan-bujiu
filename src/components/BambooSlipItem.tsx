import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import type { CollaboratorPresence, StudyGroup } from '../types';

export interface BambooSlipItemProps {
  readonly group: StudyGroup;
  readonly index: number;
  readonly totalCount: number;
  readonly isSelected: boolean;
  readonly isActivating: boolean;
  readonly canDelete?: boolean;
  readonly onSlipClick: (group: StudyGroup, event: React.MouseEvent<HTMLButtonElement>) => void;
  readonly onDeleteRequest?: (group: StudyGroup) => void;
}

interface GoldMoteSpec {
  readonly id: number;
  readonly topPct: string;
  readonly leftPct: string;
  readonly driftClass: string;
  readonly delayMs: number;
  readonly sizeClass: string;
}

const GOLD_COLUMN_MOTES: readonly GoldMoteSpec[] = [
  { id: 0, topPct: '24%', leftPct: '42%', driftClass: 'animate-gold-mote-left', delayMs: 20, sizeClass: 'w-1.5 h-1.5' },
  { id: 1, topPct: '34%', leftPct: '56%', driftClass: 'animate-gold-mote-right', delayMs: 90, sizeClass: 'w-1 h-1' },
  { id: 2, topPct: '46%', leftPct: '40%', driftClass: 'animate-gold-mote-left', delayMs: 150, sizeClass: 'w-1.5 h-1.5' },
  { id: 3, topPct: '56%', leftPct: '54%', driftClass: 'animate-gold-mote-right', delayMs: 220, sizeClass: 'w-1 h-1' },
  { id: 4, topPct: '66%', leftPct: '48%', driftClass: 'animate-gold-mote-center', delayMs: 280, sizeClass: 'w-1.5 h-1.5' },
  { id: 5, topPct: '38%', leftPct: '50%', driftClass: 'animate-gold-mote-center', delayMs: 340, sizeClass: 'w-1 h-1' },
  { id: 6, topPct: '60%', leftPct: '44%', driftClass: 'animate-gold-mote-left', delayMs: 400, sizeClass: 'w-1 h-1' },
];

const BAMBOO_TONE_CLASSES: readonly string[] = [
  'bamboo-tone-0',
  'bamboo-tone-1',
  'bamboo-tone-2',
  'bamboo-tone-3',
];

function getPeerDotClass(accentToken: CollaboratorPresence['accentToken']): string {
  switch (accentToken) {
    case 'cinnabar':
      return 'bg-cinnabar dark:bg-cinnabar-soft';
    case 'mineral-cyan':
      return 'bg-mineral-cyan dark:bg-mineral-cyan-soft';
    case 'pine-jade':
      return 'bg-pine-jade dark:bg-highlight-celadon';
    case 'gold-radiant':
      return 'bg-gold-radiant dark:bg-gold-glow';
  }
}

/**
 * Computes a non-uniform ease-out stagger delay from LEFT to RIGHT
 * so slender bamboo slips cascade outward smoothly from the left rolled cylinder under 250ms.
 */
function computeLeftToRightUnrollDelay(index: number, totalCount: number): number {
  if (totalCount <= 1) return 0;
  const cappedMax = Math.min(totalCount - 1, 7);
  const clampedIdx = Math.min(index, cappedMax);
  const progress = cappedMax === 0 ? 0 : clampedIdx / cappedMax;
  const maxSpreadSeconds = Math.min(0.24, cappedMax * 0.044);
  return Number(((1 - Math.pow(1 - progress, 1.7)) * maxSpreadSeconds).toFixed(3));
}

export const BambooSlipItem: React.FC<BambooSlipItemProps> = ({
  group,
  index,
  totalCount,
  isSelected,
  isActivating,
  canDelete = false,
  onSlipClick,
  onDeleteRequest,
}) => {
  const reduceMotion = useReducedMotion();
  const unrollDelay = reduceMotion ? 0 : computeLeftToRightUnrollDelay(index, totalCount);
  const initialOffsetX = reduceMotion ? 0 : -Math.min(64, 22 + index * 8);

  const nameChars = Array.from(group.name);
  const visibleMembers = group.members.slice(0, 4);
  const toneClass = BAMBOO_TONE_CLASSES[index % BAMBOO_TONE_CLASSES.length];

  const calligraphySizeClass =
    nameChars.length >= 10
      ? 'text-[13px] sm:text-[14px]'
      : nameChars.length >= 7
        ? 'text-[15px] sm:text-[16.5px]'
        : 'text-[17px] sm:text-[18.5px]';

  const ariaLabel = group.isEmpty
    ? '空白竹簡：點擊新建或加入共讀群組'
    : `${group.name}（群組代碼 ${group.code}，共 ${group.subjects.length} 個科目）`;

  return (
    /* Outer wrapper owns ONLY the left-to-right unroll entrance & z-index elevation,
       keeping the inner hover levitation transform 100% independent! */
    <motion.div
      className={[
        'relative shrink-0',
        isActivating
          ? 'z-40'
          : isSelected
            ? 'z-30'
            : 'z-10 hover:z-30 focus-within:z-30',
      ].join(' ')}
      initial={{
        opacity: 0,
        transform: reduceMotion
          ? 'translate3d(0, 0, 0) scale3d(1, 1, 1)'
          : `translate3d(${initialOffsetX}px, 0, 0) scale3d(0.95, 0.95, 1)`,
      }}
      animate={{
        opacity: 1,
        transform: 'translate3d(0, 0, 0) scale3d(1, 1, 1)',
      }}
      exit={{
        opacity: 0,
        transform: reduceMotion
          ? 'translate3d(0, 0, 0) scale3d(1, 1, 1)'
          : 'translate3d(-34px, 0, 0) scale3d(0.95, 0.95, 1)',
        transition: {
          duration: 0.18,
          ease: [0.23, 1, 0.32, 1],
        },
      }}
      transition={
        reduceMotion
          ? { duration: 0.16, ease: 'easeOut' }
          : {
              type: 'spring',
              stiffness: 185,
              damping: 23,
              mass: 0.88,
              delay: unrollDelay,
            }
      }
    >
      {/* Shared hover-levitation container wrapping BOTH the main slip button AND the sibling
          crown delete trigger so moving the pointer onto '×' never drops the lifted slip. */}
      <div
        className={[
          'group/slip relative rounded-[3px] bamboo-slip-interactive',
          isActivating
            ? '-translate-y-4 scale-[1.045]'
            : isSelected
              ? '-translate-y-5 scale-[1.035]'
              : '',
        ].join(' ')}
      >
        <button
          type="button"
          draggable={false}
          onClick={(event) => onSlipClick(group, event)}
          aria-label={ariaLabel}
          aria-pressed={!group.isEmpty ? isSelected : undefined}
          className={[
            'group relative flex flex-col items-center justify-between',
            'w-[42px] sm:w-[48px] h-[364px] sm:h-[424px] max-h-[68dvh]',
            'py-3 px-0.5 rounded-[3px] bamboo-slip-surface',
            toneClass,
            'border-y border-x border-bamboo-bark/65 dark:border-bamboo-bark/80',
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-radiant cursor-pointer select-none',
            isActivating
              ? 'border-gold-radiant/75 shadow-bamboo-lift'
              : isSelected
                ? 'border-gold-radiant/80 shadow-bamboo-lift ring-1 ring-gold-radiant/60'
                : '',
          ].join(' ')}
        >
        {/* Warm dark-amber contrast vignette (opacity 0 -> 0.42) so molten gold calligraphy blazes vividly */}
        {isActivating && !group.isEmpty && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[3px] z-[5] bamboo-gold-vignette"
          />
        )}

        {/* Top Bamboo Cross-Cut Chamfer Rim */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-[2px] h-[2px] rounded-full bg-xuan-elevated/35 dark:bg-bamboo-light/20 z-10"
        />

        {/* Authentic Close-Knit Upper Twin Braided Hemp Binding Cords (編聯上麻繩) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[10.8%] -inset-x-[2px] h-[5.5px] flex flex-col justify-between z-10"
        >
          <span className="block w-full h-[2px] rounded-full bamboo-hemp-cord" />
          <span className="block w-full h-[2px] rounded-full bamboo-hemp-cord opacity-90" />
          {/* Dark hemp binding notch creases at left & right slat seams */}
          <span className="absolute -left-[1px] -top-[0.5px] bottom-0 w-[2px] bg-bamboo-bark/85 dark:bg-night-ink/85 rounded-r-sm" />
          <span className="absolute -right-[1px] -top-[0.5px] bottom-0 w-[2px] bg-bamboo-bark/85 dark:bg-night-ink/85 rounded-l-sm" />
        </div>

        {/* Carved Natural Bamboo Node Joint 1 (上竹節) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[24%] inset-x-0.5 flex flex-col opacity-70 z-[6]"
        >
          <span className="block h-[1.5px] w-full bg-bamboo-bark/35 dark:bg-night-ink/55" />
          <span className="block h-[1px] w-full bg-xuan-elevated/25 dark:bg-bamboo-light/10" />
        </div>

        {/* Carved Natural Bamboo Node Joint 2 (下竹節) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[76%] inset-x-0.5 flex flex-col opacity-70 z-[6]"
        >
          <span className="block h-[1.5px] w-full bg-bamboo-bark/35 dark:bg-night-ink/55" />
          <span className="block h-[1px] w-full bg-xuan-elevated/25 dark:bg-bamboo-light/10" />
        </div>

        {/* Authentic Close-Knit Lower Twin Braided Hemp Binding Cords (編聯下麻繩) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-[10.8%] -inset-x-[2px] h-[5.5px] flex flex-col justify-between z-10"
        >
          <span className="block w-full h-[2px] rounded-full bamboo-hemp-cord" />
          <span className="block w-full h-[2px] rounded-full bamboo-hemp-cord opacity-90" />
          <span className="absolute -left-[1px] -top-[0.5px] bottom-0 w-[2px] bg-bamboo-bark/85 dark:bg-night-ink/85 rounded-r-sm" />
          <span className="absolute -right-[1px] -top-[0.5px] bottom-0 w-[2px] bg-bamboo-bark/85 dark:bg-night-ink/85 rounded-l-sm" />
        </div>

        {/* Top Crown Zone */}
        <div className="relative z-10 h-4 flex items-center justify-center">
          {!group.isEmpty && isSelected && !isActivating && !canDelete && (
            <span
              aria-hidden="true"
              className="w-1.5 h-1.5 rounded-full bg-gold-glow shadow-gold-aura"
            />
          )}
        </div>

        {/* Center Calligraphy Zone (strictly between upper and lower braided hemp cords) */}
        <div className="relative z-10 flex-1 w-full flex flex-col items-center justify-center py-3 overflow-visible">
          {group.isEmpty ? (
            /* Empty uncarved honey-bamboo slip: subtle carved ink circle & seal motif */
            <div className="flex flex-col items-center justify-center opacity-70 group-hover:opacity-100 transition-opacity duration-200">
              <svg
                viewBox="0 0 36 36"
                className="w-6 h-6 text-bamboo-bark/80 dark:text-bamboo-light/75"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M18 4.5C25.4 4.5 31.2 10.2 31.4 17.6C31.6 25.1 25.6 31.4 18.1 31.5C10.5 31.6 4.6 25.5 4.6 18C4.6 12.1 8.4 7.1 13.7 5.2"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeDasharray="2.5 2.5"
                />
                <rect
                  x="13"
                  y="13"
                  width="10"
                  height="10"
                  rx="1.5"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  className="opacity-80"
                />
                <path
                  d="M18 15.5V20.5M15.5 18H20.5"
                  stroke="currentColor"
                  strokeWidth="1.25"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          ) : (
            <div className="relative w-full flex flex-col items-center justify-center gap-2.5 max-h-full">
              {/* Narrow vertical golden light core behind the letters (opacity 0 -> 0.85, zero blur) */}
              {isActivating && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-x-2 -inset-y-4 z-0 bamboo-gold-core"
                />
              )}

              {/* Delicate rising golden ink motes strictly along vertical calligraphy column */}
              {isActivating && !reduceMotion && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-x-1 -inset-y-3 z-20 overflow-visible"
                >
                  {GOLD_COLUMN_MOTES.map((mote) => (
                    <span
                      key={mote.id}
                      style={{
                        top: mote.topPct,
                        left: mote.leftPct,
                        animationDelay: `${mote.delayMs}ms`,
                      }}
                      className={`absolute rounded-full bg-gold-glow shadow-gold-aura ${mote.driftClass} ${mote.sizeClass}`}
                    />
                  ))}
                </div>
              )}

              {/* Vertical Regular Script Carved Calligraphy Group Name + Pre-Composited Gold Overlay
                  Uses an explicit centered vertical character column instead of writing-mode: vertical-rl
                  so iOS/iPadOS/macOS WebKit never shifts text right or seal left inside flex buttons! */}
              <span
                data-slip-title="true"
                className="relative z-10 block w-full max-h-[228px] sm:max-h-[268px] overflow-visible"
              >
                {/* Base static carved ink text */}
                <span
                  className={[
                    'flex flex-col items-center justify-center w-full text-center font-kaiti font-medium gap-[1.5px]',
                    'bamboo-engraved-ink transition-opacity duration-500 max-h-[228px] sm:max-h-[268px] overflow-hidden',
                    calligraphySizeClass,
                    isActivating ? 'opacity-10' : 'opacity-100',
                  ].join(' ')}
                >
                  {nameChars.map((ch, charIdx) => (
                    <span
                      key={`${charIdx}-${ch}`}
                      className="block w-full text-center leading-[1.12]"
                    >
                      {ch}
                    </span>
                  ))}
                </span>

                {/* Pre-composited molten white-gold overlay — sub-pixel locked to base characters */}
                {isActivating && (
                  <span
                    aria-hidden="true"
                    className={[
                      'pointer-events-none select-none absolute inset-0 flex flex-col items-center justify-center w-full text-center',
                      'font-kaiti font-medium gap-[1.5px]',
                      'gold-text-bloom-overlay max-h-[228px] sm:max-h-[268px] overflow-visible',
                      calligraphySizeClass,
                    ].join(' ')}
                  >
                    {nameChars.map((ch, charIdx) => (
                      <span
                        key={`gold-${charIdx}-${ch}`}
                        className="block w-full text-center leading-[1.12]"
                      >
                        {ch}
                      </span>
                    ))}
                  </span>
                )}
              </span>

              {/* Crisp Dainty 18x18px Cinnabar Scholar Seal Stamp (朱印) */}
              <span
                data-slip-seal="true"
                aria-hidden="true"
                className={[
                  'relative z-10 mx-auto inline-flex items-center justify-center w-[18px] h-[18px] rounded-[2px] border font-kaiti text-[10px] leading-none shrink-0 transition-[transform,opacity] duration-200',
                  isActivating
                    ? 'bg-cinnabar border-gold-glow/85 text-gold-glow scale-105'
                    : 'bg-cinnabar/90 dark:bg-cinnabar-soft/90 border-cinnabar text-xuan-elevated',
                ].join(' ')}
              >
                {group.sealText || group.name.charAt(0) || '卷'}
              </span>
            </div>
          )}
        </div>

        {/* Bottom Foot Zone: Subtle Active Peer Presence Dots */}
        <div className="relative z-10 h-4 flex items-center justify-center gap-0.5">
          {!group.isEmpty &&
            visibleMembers.map((member) => (
              <span
                key={member.id}
                title={member.name}
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full opacity-90 ring-1 ring-bamboo-bark/30 ${getPeerDotClass(member.accentToken)}`}
              />
            ))}
        </div>

        {/* Bottom Bamboo Cross-Cut Chamfer Edge */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 inset-x-[2px] h-[2px] rounded-full bg-bamboo-bark/55 dark:bg-night-ink/65 z-10"
        />
        </button>

        {/* Discreet Top-Crown Delete Trigger (Sibling of slip button — zero nested buttons,
            lifts seamlessly with the slip on hover/focus/touch-select so pointer never drops off) */}
        {canDelete && !isActivating && (
          <button
            type="button"
            data-slip-delete="true"
            draggable={false}
            onPointerDown={(event) => {
              event.stopPropagation();
            }}
            onClick={(event) => {
              event.stopPropagation();
              onDeleteRequest?.(group);
            }}
            aria-label={group.isEmpty ? '移除空白竹簡' : `刪除「${group.name}」群組`}
            title={group.isEmpty ? '移除空白竹簡' : '刪除群組'}
            className={[
              'absolute top-[6px] left-1/2 -translate-x-1/2 z-30',
              'w-[22px] h-[22px] sm:w-[24px] sm:h-[24px] rounded-full',
              'inline-flex items-center justify-center',
              'bg-xuan-elevated/90 dark:bg-night-slate/90 text-ink-wash dark:text-ink-paper-light/85',
              'border border-bamboo-bark/50 dark:border-bamboo-mid/45 shadow-xuan-whisper',
              'hover:bg-cinnabar dark:hover:bg-cinnabar-soft hover:text-xuan-elevated hover:border-cinnabar',
              'focus:outline-none focus-visible:ring-2 focus-visible:ring-cinnabar',
              'transition-[opacity,transform,background-color,color,border-color] duration-150 cursor-pointer tactile-press',
              isSelected
                ? 'opacity-100 scale-100 pointer-events-auto'
                : 'opacity-0 scale-90 pointer-events-none group-hover/slip:opacity-100 group-hover/slip:scale-100 group-hover/slip:pointer-events-auto group-focus-within/slip:opacity-100 group-focus-within/slip:scale-100 group-focus-within/slip:pointer-events-auto',
            ].join(' ')}
          >
            <X className="w-3 h-3 stroke-[2.2]" />
          </button>
        )}
      </div>
    </motion.div>
  );
};

export default BambooSlipItem;
