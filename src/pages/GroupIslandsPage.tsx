import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Check, Copy, Plus } from 'lucide-react';
import { CreateSubjectModal } from '../components/CreateSubjectModal';
import { FlyingSkiffsLayer } from '../components/FlyingSkiffsLayer';
import { InkBrushFab } from '../components/InkBrushFab';
import { InkIslandArtwork } from '../components/InkIslandArtwork';
import { APP_COPY, ISLAND_VARIANTS, MAX_SUBJECT_ISLANDS } from '../data/mockData';
import type {
  CloudSyncState,
  CollaboratorPresence,
  StudyGroup,
  SubjectIsland,
} from '../types';

export interface GroupIslandsPageProps {
  readonly group: StudyGroup;
  readonly cloud: CloudSyncState;
  readonly onBackToLanding: () => void;
  readonly onAddSubject: (
    groupId: string,
    name: string,
    preferredVariant?: number,
  ) => SubjectIsland | null;
  readonly onEnterSubject: (
    subject: SubjectIsland,
    clientX: number,
    clientY: number,
  ) => void;
}

const ACCENT_SEAL_CLASSES: Record<CollaboratorPresence['accentToken'], string> = {
  cinnabar: 'bg-cinnabar/15 text-cinnabar border-cinnabar/45 dark:bg-cinnabar/25 dark:text-cinnabar-soft',
  'mineral-cyan':
    'bg-mineral-cyan/15 text-mineral-cyan border-mineral-cyan/45 dark:bg-mineral-cyan/25 dark:text-mineral-cyan-soft',
  'pine-jade':
    'bg-pine-jade/15 text-pine-jade border-pine-jade/45 dark:bg-pine-jade/25 dark:text-highlight-celadon',
  'gold-radiant':
    'bg-ochre-warm/15 text-ochre-warm border-ochre-warm/45 dark:bg-ochre-warm/25 dark:text-bamboo-light',
};

function getDesktopIslandWidthClass(totalCount: number): string {
  if (totalCount <= 5) return 'w-[180px] md:w-[218px] lg:w-[244px]';
  if (totalCount <= 10) return 'w-[154px] md:w-[186px] lg:w-[208px]';
  return 'w-[136px] md:w-[162px] lg:w-[178px]';
}

export const GroupIslandsPage: React.FC<GroupIslandsPageProps> = ({
  group,
  cloud,
  onBackToLanding,
  onAddSubject,
  onEnterSubject,
}) => {
  const uid = useId().replace(/:/g, '');
  const reduceMotion = useReducedMotion();
  const [modalOpen, setModalOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [armedSubjectId, setArmedSubjectId] = useState<string | null>(null);
  const [enteringSubjectId, setEnteringSubjectId] = useState<string | null>(null);
  const [newlyCreatedId, setNewlyCreatedId] = useState<string | null>(null);
  const [limitNoticeVisible, setLimitNoticeVisible] = useState(false);

  const lastPointerTypeRef = useRef<string>('mouse');
  const copyTimerRef = useRef<number | null>(null);
  const limitTimerRef = useRef<number | null>(null);
  const createdTimerRef = useRef<number | null>(null);
  const enterResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (limitTimerRef.current !== null) window.clearTimeout(limitTimerRef.current);
      if (createdTimerRef.current !== null) window.clearTimeout(createdTimerRef.current);
      if (enterResetTimerRef.current !== null) window.clearTimeout(enterResetTimerRef.current);
    };
  }, []);

  // Reset transient selection states if group changes
  useEffect(() => {
    setArmedSubjectId(null);
    setEnteringSubjectId(null);
    setNewlyCreatedId(null);
  }, [group.id]);

  const handleCopyCode = useCallback(async () => {
    if (!group.code) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(group.code);
      } else {
        const helper = document.createElement('textarea');
        helper.value = group.code;
        helper.setAttribute('readonly', '');
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        document.body.removeChild(helper);
      }
      setCopiedCode(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setCopiedCode(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedCode(false), 2000);
    }
  }, [group.code]);

  const handleOpenCreate = useCallback(() => {
    if (group.subjects.length >= MAX_SUBJECT_ISLANDS) {
      setLimitNoticeVisible(true);
      if (limitTimerRef.current !== null) window.clearTimeout(limitTimerRef.current);
      limitTimerRef.current = window.setTimeout(() => setLimitNoticeVisible(false), 3200);
      return;
    }
    setArmedSubjectId(null);
    setModalOpen(true);
  }, [group.subjects.length]);

  const handleCreateSubject = useCallback(
    (name: string, preferredVariant?: number) => {
      const created = onAddSubject(group.id, name, preferredVariant);
      if (created) {
        setNewlyCreatedId(created.id);
        if (createdTimerRef.current !== null) window.clearTimeout(createdTimerRef.current);
        createdTimerRef.current = window.setTimeout(() => {
          setNewlyCreatedId((prev) => (prev === created.id ? null : prev));
        }, 1800);
      }
    },
    [group.id, onAddSubject],
  );

  const handleIslandClick = useCallback(
    (subject: SubjectIsland, event: React.MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      const pointerType = lastPointerTypeRef.current;

      // Touch devices: first tap elevates/zooms; second tap soars through mountain clouds
      if (pointerType === 'touch' && armedSubjectId !== subject.id) {
        setArmedSubjectId(subject.id);
        return;
      }

      // Lock cloud-piercing flight straight into the misty mountain heart of the clicked island
      const rect = event.currentTarget.getBoundingClientRect();
      const originX = rect.left + rect.width / 2;
      const originY = rect.top + rect.height * 0.44;

      setArmedSubjectId(subject.id);
      setEnteringSubjectId(subject.id);
      onEnterSubject(subject, originX, originY);

      if (enterResetTimerRef.current !== null) window.clearTimeout(enterResetTimerRef.current);
      enterResetTimerRef.current = window.setTimeout(() => {
        setEnteringSubjectId(null);
      }, 1580);
    },
    [armedSubjectId, onEnterSubject],
  );

  const handleIslandPointerDown = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    lastPointerTypeRef.current = event.pointerType || 'mouse';
  }, []);

  const handleClearArmed = useCallback(() => {
    if (armedSubjectId !== null) {
      setArmedSubjectId(null);
    }
  }, [armedSubjectId]);

  const subjectCount = group.subjects.length;
  const desktopWidthClass = getDesktopIslandWidthClass(subjectCount);

  const renderIslandButton = (
    subject: SubjectIsland,
    index: number,
    isMobileCard: boolean,
  ) => {
    const isArmed = armedSubjectId === subject.id;
    const isEntering = enteringSubjectId === subject.id;
    const isNewlyAdded = newlyCreatedId === subject.id;
    const nodeCount = subject.mindMap.nodes.length;
    const variantMeta = ISLAND_VARIANTS[subject.variantIndex % ISLAND_VARIANTS.length];
    const floatDelay = `${-((index * 1.13) % 5.6).toFixed(2)}s`;
    const floatDuration = `${(5.2 + (index % 4) * 0.45).toFixed(2)}s`;

    return (
      /* Layer 1: Staggered entrance animation ONLY */
      <motion.div
        key={subject.id}
        initial={{
          opacity: 0,
          transform: reduceMotion ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(0, 34px, 0) scale(0.92)',
        }}
        animate={{
          opacity: 1,
          transform: 'translate3d(0, 0, 0) scale(1)',
        }}
        transition={
          reduceMotion
            ? { duration: 0.18, ease: 'easeOut' }
            : {
                type: 'spring',
                stiffness: 125,
                damping: 19,
                delay: isNewlyAdded ? 0 : Math.min(index * 0.03, 0.24),
              }
        }
        className={isMobileCard ? 'w-full' : desktopWidthClass}
      >
        {/* Layer 2: Continuous idle bobbing float ONLY (strictly separated from hover scale!) */}
        <div
          className="animate-island-float"
          style={{
            animationDelay: floatDelay,
            animationDuration: floatDuration,
          }}
        >
          {/* Layer 3: Independent interactive hover-zoom button (ZERO gold on islands!) */}
          <button
            type="button"
            onPointerDown={handleIslandPointerDown}
            onClick={(e) => handleIslandClick(subject, e)}
            aria-label={`進入科目「${subject.name}」（${nodeCount} ${APP_COPY.islandScene.nodesUnit}）`}
            className={[
              'group relative w-full flex flex-col items-center text-center cursor-pointer select-none',
              'rounded-island px-1.5 pt-1 pb-2',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mineral-cyan/75 focus-visible:ring-offset-2 focus-visible:ring-offset-xuan-paper dark:focus-visible:ring-offset-night-ink',
              'island-hover-zoom',
              isArmed || isEntering
                ? 'motion-safe:scale-[1.08] motion-safe:-translate-y-1.5 drop-shadow-[0_20px_28px_rgba(30,29,27,0.18)]'
                : '',
            ].join(' ')}
          >
            {/* Hand-Painted Image-1 Style Shuimo Floating Island Artwork */}
            <div className="relative w-full">
              <InkIslandArtwork
                variantIndex={subject.variantIndex}
                highlighted={isArmed || isEntering || isNewlyAdded}
              />
            </div>

            {/* Subject Regular Script Title + Carved Cinnabar Dot (pure Shuimo ink, ZERO gold) */}
            <div className="-mt-2 relative z-10 flex flex-col items-center max-w-full">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-xuan-paper/95 dark:bg-night-ink/90 border border-ink-wash/15 dark:border-ink-mist/25">
                <span
                  aria-hidden="true"
                  className={[
                    'w-1.5 h-1.5 rounded-full shrink-0 transition-colors duration-150',
                    isEntering || isArmed
                      ? 'bg-mineral-cyan dark:bg-mineral-cyan-soft'
                      : 'bg-cinnabar/85 group-hover:bg-mineral-cyan dark:group-hover:bg-mineral-cyan-soft',
                  ].join(' ')}
                />
                <span
                  className={[
                    'font-kaiti font-medium tracking-wider leading-snug truncate max-w-[144px] sm:max-w-[184px] transition-colors duration-150',
                    isMobileCard ? 'text-[15px]' : 'text-base md:text-[17px]',
                    isEntering || isArmed
                      ? 'text-mineral-cyan dark:text-ink-paper-light'
                      : 'text-ink-deep dark:text-ink-paper-light group-hover:text-mineral-cyan dark:group-hover:text-ink-paper-light',
                  ].join(' ')}
                >
                  {subject.name}
                </span>
              </div>

              {/* Subtle node count & touch-armed enter cue (Shuimo mineral-cyan, zero gold) */}
              <div
                className={[
                  'mt-1 flex items-center gap-1.5 text-[11px] font-sans transition-opacity duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]',
                  isMobileCard
                    ? 'opacity-90'
                    : isArmed || isEntering
                      ? 'opacity-100'
                      : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
                ].join(' ')}
              >
                <span className="px-2 py-0.5 rounded-full bg-xuan-elevated/90 dark:bg-night-slate/90 border border-ink-wash/15 dark:border-ink-mist/25 text-ink-wash dark:text-ink-paper-light/80 font-mono tabular-nums shadow-xuan-whisper">
                  {nodeCount} {APP_COPY.islandScene.nodesUnit}
                </span>
                {isArmed && !isEntering && (
                  <span className="px-2 py-0.5 rounded-full bg-mineral-cyan/15 border border-mineral-cyan/45 text-mineral-cyan dark:text-mineral-cyan-soft font-kaiti">
                    穿雲入界
                  </span>
                )}
              </div>

              {!isMobileCard && variantMeta && (
                <span className="sr-only">
                  {variantMeta.poemName}（{variantMeta.motif}）
                </span>
              )}
            </div>
          </button>
        </div>
      </motion.div>
    );
  };

  return (
    <div
      onClick={handleClearArmed}
      className="relative w-full h-full min-h-[100dvh] flex flex-col overflow-hidden text-ink-deep dark:text-ink-paper-light"
    >
      {/* Distant Shuimo Ink-Wash Horizon Mountain Silhouettes & Ambient Cloud Mist */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 h-[38dvh] min-h-[210px] z-0 overflow-hidden"
      >
        <svg
          viewBox="0 0 1440 340"
          preserveAspectRatio="none"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full"
        >
          <defs>
            <linearGradient id={`${uid}-far-mt`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: 'var(--ink-mist)' }} stopOpacity="0.16" />
              <stop offset="72%" style={{ stopColor: 'var(--ink-mist)' }} stopOpacity="0.06" />
              <stop offset="100%" style={{ stopColor: 'var(--xuan-paper)' }} stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${uid}-mid-mt`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: 'var(--mineral-cyan)' }} stopOpacity="0.13" />
              <stop offset="68%" style={{ stopColor: 'var(--ink-wash)' }} stopOpacity="0.07" />
              <stop offset="100%" style={{ stopColor: 'var(--xuan-paper)' }} stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${uid}-near-mt`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: 'var(--ink-wash)' }} stopOpacity="0.16" />
              <stop offset="75%" style={{ stopColor: 'var(--ink-mist)' }} stopOpacity="0.06" />
              <stop offset="100%" style={{ stopColor: 'var(--xuan-paper)' }} stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Farthest misty ridge */}
          <path
            d="M0 245 Q130 145 265 190 T545 140 T830 185 T1120 130 T1440 198 L1440 340 L0 340 Z"
            fill={`url(#${uid}-far-mt)`}
          />
          {/* Middle celadon-tinted mountain silhouette */}
          <path
            d="M0 278 Q180 188 355 232 T710 176 T1045 224 T1320 168 L1440 218 L1440 340 L0 340 Z"
            fill={`url(#${uid}-mid-mt)`}
          />
          {/* Foreground low shore mist ridge */}
          <path
            d="M0 302 Q220 236 450 272 T920 244 T1290 276 L1440 256 L1440 340 L0 340 Z"
            fill={`url(#${uid}-near-mt)`}
          />
        </svg>

        {/* Subtle low cloud mist veil */}
        <div
          className="absolute inset-x-0 bottom-8 h-20 opacity-45"
          style={{
            background:
              'radial-gradient(ellipse 46% 65% at 24% 60%, var(--xuan-elevated), transparent 72%), radial-gradient(ellipse 42% 60% at 78% 55%, var(--xuan-elevated), transparent 70%)',
          }}
        />
      </div>

      {/* Minimal, Refined Top Navigation Cluster & Study-Buddy Presence Bar */}
      <header
        className="relative z-20 shrink-0 px-4 sm:px-6 pb-2 flex flex-wrap items-center justify-between gap-2.5"
        style={{
          paddingTop: 'max(0.875rem, env(safe-area-inset-top, 0px))',
        }}
      >
        {/* Top-Left Navigation Pill: Back, Seal, Group Name, One-Click Copy Code */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-2 sm:gap-2.5 max-w-full px-2 py-1.5 rounded-2xl bg-xuan-elevated/90 dark:bg-night-slate/90 backdrop-blur-md border border-bamboo-deep/20 dark:border-bamboo-mid/20 shadow-xuan-whisper"
        >
          <button
            type="button"
            onClick={onBackToLanding}
            aria-label={APP_COPY.islandScene.backToScroll}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[40px] rounded-xl text-sm font-sans text-ink-wash hover:text-ink-deep dark:text-ink-paper-light/80 dark:hover:text-ink-paper-light hover:bg-xuan-warm/80 dark:hover:bg-night-elevated transition-[background-color,color,transform] duration-150 tactile-press shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="sm:hidden">返案</span>
            <span className="hidden sm:inline">{APP_COPY.islandScene.backToScroll}</span>
          </button>

          <span
            aria-hidden="true"
            className="w-px h-5 bg-bamboo-deep/20 dark:bg-bamboo-mid/20 shrink-0"
          />

          {/* Carved Cinnabar Group Seal */}
          {group.sealText && (
            <span
              aria-hidden="true"
              className="w-7 h-7 rounded-[4px] border border-cinnabar/70 bg-cinnabar/10 text-cinnabar dark:text-cinnabar-soft font-kaiti text-sm leading-none flex items-center justify-center shrink-0"
            >
              {group.sealText}
            </span>
          )}

          {/* Group Name in Regular Script */}
          <h1 className="font-kaiti text-base sm:text-lg font-medium tracking-wider text-ink-deep dark:text-ink-paper-light truncate max-w-[132px] sm:max-w-[240px]">
            {group.name}
          </h1>

          {/* One-Click Copy Group Code Badge */}
          {group.code && (
            <button
              type="button"
              onClick={handleCopyCode}
              title={APP_COPY.islandScene.copyCode}
              aria-label={`${APP_COPY.islandScene.copyCode} ${group.code}`}
              className={[
                'inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[34px] rounded-xl border text-xs font-mono tabular-nums tracking-wider transition-[background-color,border-color,color,transform] duration-150 tactile-press shrink-0',
                copiedCode
                  ? 'bg-pine-jade/15 border-pine-jade/50 text-pine-jade dark:text-highlight-celadon'
                  : 'bg-xuan-paper/90 dark:bg-night-ink/80 border-bamboo-deep/20 dark:border-bamboo-mid/20 text-ink-wash dark:text-ink-paper-light/80 hover:border-mineral-cyan/60 hover:text-ink-deep dark:hover:text-ink-paper-light',
              ].join(' ')}
            >
              {copiedCode ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span className="font-sans tracking-normal">
                    {APP_COPY.islandScene.copiedCode}
                  </span>
                </>
              ) : (
                <>
                  <span>{group.code}</span>
                  <Copy className="w-3 h-3 opacity-70" />
                </>
              )}
            </button>
          )}
        </div>

        {/* Online Study-Buddies Presence Pill & Capacity Indicator */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-2.5 px-3 py-1.5 min-h-[42px] rounded-2xl bg-xuan-elevated/90 dark:bg-night-slate/90 backdrop-blur-md border border-bamboo-deep/20 dark:border-bamboo-mid/20 shadow-xuan-whisper"
        >
          {/* Overlapping Carved Seal Avatars for Online Collaborators */}
          <div className="flex items-center -space-x-1.5" aria-label="線上共讀書友">
            {group.members.slice(0, 4).map((member) => (
              <span
                key={member.id}
                title={member.name}
                className={[
                  'w-7 h-7 rounded-full border font-kaiti text-xs flex items-center justify-center shadow-xuan-whisper ring-2 ring-xuan-elevated dark:ring-night-slate',
                  ACCENT_SEAL_CLASSES[member.accentToken],
                ].join(' ')}
              >
                {member.sealChar}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-1.5 text-xs font-sans text-ink-wash dark:text-ink-paper-light/80">
            <span
              aria-hidden="true"
              className={[
                'w-2 h-2 rounded-full',
                cloud.connected ? 'bg-mineral-cyan dark:bg-mineral-cyan-soft' : 'bg-ink-mist',
              ].join(' ')}
            />
            <span className="tabular-nums">
              {group.members.length} 位書友
              {cloud.connected ? '共讀中' : '離線暫存'}
            </span>
          </div>

          <span
            aria-hidden="true"
            className="hidden md:inline-block w-px h-4 bg-bamboo-deep/20 dark:bg-bamboo-mid/20"
          />

          <span className="hidden md:inline-flex items-center gap-1 text-xs font-mono tabular-nums text-ink-wash dark:text-ink-paper-light/75">
            <span>
              {subjectCount}/{MAX_SUBJECT_ISLANDS}
            </span>
            <span className="font-sans">{APP_COPY.islandScene.islandsCountLabel}</span>
          </span>
        </div>
      </header>

      {/* Main Floating Islands Sky Stage */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col">
        {subjectCount === 0 ? (
          /* Composed Shuimo Empty State */
          <div className="flex-1 flex flex-col items-center justify-center px-6 pb-20 text-center">
            <motion.div
              initial={{ opacity: 0, transform: reduceMotion ? 'scale(1)' : 'translate3d(0, 20px, 0) scale(0.94)' }}
              animate={{ opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' }}
              transition={{ type: 'spring', stiffness: 120, damping: 18 }}
              className="flex flex-col items-center max-w-md"
            >
              <div className="w-52 sm:w-60 opacity-70 animate-island-float">
                <InkIslandArtwork variantIndex={0} />
              </div>
              <p className="mt-2 font-kaiti text-lg sm:text-xl text-ink-deep dark:text-ink-paper-light tracking-wide leading-relaxed">
                {APP_COPY.islandScene.emptyIslandsPrompt}
              </p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenCreate();
                }}
                className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl font-sans text-sm font-medium bg-ink-deep text-xuan-paper dark:bg-xuan-paper dark:text-night-ink shadow-xuan-whisper hover:opacity-90 transition-[opacity,transform] duration-150 tactile-press"
              >
                <Plus className="w-4 h-4" />
                <span>{APP_COPY.islandScene.createSubjectSubmit}</span>
              </button>
            </motion.div>
          </div>
        ) : (
          <>
            {/* Desktop & Tablet Poetic Open-Sky Archipelago (sm+) */}
            <div className="hidden sm:block relative flex-1 w-full max-w-[1600px] mx-auto">
              {/* Animated Flying Skiffs gliding between neighboring islands */}
              <FlyingSkiffsLayer subjects={group.subjects} className="z-0" />

              {/* Floating Shuimo Subject Islands positioned across organic cloud strata */}
              <div className="relative z-10 w-full h-full">
                {group.subjects.map((subject, index) => {
                  const isElevated =
                    armedSubjectId === subject.id || enteringSubjectId === subject.id;
                  return (
                    <div
                      key={subject.id}
                      style={{
                        left: `${subject.position.x}%`,
                        top: `${subject.position.y}%`,
                      }}
                      className={[
                        'absolute -translate-x-1/2 -translate-y-1/2',
                        isElevated ? 'z-30' : 'z-10 hover:z-30 focus-within:z-30',
                      ].join(' ')}
                    >
                      {renderIslandButton(subject, index, false)}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Narrow Mobile Scrollable 2-Column Misty Island Archipelago (< 640px) */}
            <div className="sm:hidden relative flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-28">
              <div className="grid grid-cols-2 gap-x-3 gap-y-4 items-start">
                {group.subjects.map((subject, index) => (
                  <div
                    key={subject.id}
                    className={index % 2 === 1 ? 'mt-5' : ''}
                  >
                    {renderIslandButton(subject, index, true)}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </main>

      {/* Gentle Max-15 Capacity Notice Toast */}
      <AnimatePresence>
        {limitNoticeVisible && (
          <motion.div
            key="max-islands-toast"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, transform: 'translate3d(-50%, 12px, 0) scale(0.96)' }}
            animate={{ opacity: 1, transform: 'translate3d(-50%, 0, 0) scale(1)' }}
            exit={{ opacity: 0, transform: 'translate3d(-50%, 8px, 0) scale(0.96)' }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="fixed z-40 left-1/2 bottom-24 sm:bottom-8 max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-2xl bg-xuan-elevated/95 dark:bg-night-slate/95 backdrop-blur-md border border-cinnabar/35 shadow-xuan-float text-xs sm:text-sm font-sans text-ink-deep dark:text-ink-paper-light text-center"
          >
            {APP_COPY.islandScene.maxReachedNotice}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom-Right Realistic Small Chinese Ink Brush FAB */}
      <InkBrushFab
        count={subjectCount}
        maxCount={MAX_SUBJECT_ISLANDS}
        onClick={handleOpenCreate}
      />

      {/* Create Subject Modal with 15 Live Image-1 Shuimo Island Previews */}
      <CreateSubjectModal
        open={modalOpen}
        existingSubjects={group.subjects}
        onClose={() => setModalOpen(false)}
        onCreate={handleCreateSubject}
      />
    </div>
  );
};

export default GroupIslandsPage;
