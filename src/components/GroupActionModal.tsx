import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Check, Copy, KeyRound, PlusCircle, X } from 'lucide-react';
import { APP_COPY } from '../data/mockData';
import type { JoinGroupResult } from '../hooks/useRealtimeSync';
import type { StudyGroup } from '../types';

export interface GroupActionModalProps {
  readonly isOpen: boolean;
  readonly targetSlipId: string | null;
  readonly onClose: () => void;
  readonly onCreateGroup: (slipId: string, name: string, sealText: string) => StudyGroup;
  readonly onJoinGroup: (slipId: string, code: string) => JoinGroupResult;
  readonly onEnterCreatedGroup?: (group: StudyGroup, clientX: number, clientY: number) => void;
  readonly onGroupJoined?: (groupId: string) => void;
}

type ModalTab = 'create' | 'join';

const SEAL_PRESETS: readonly string[] = ['卷', '墨', '書', '硯', '學', '竹'];
const QUICK_TRY_CODES: readonly string[] = ['JUAN88', 'INK2026', 'SHUYUAN'];

export const GroupActionModal: React.FC<GroupActionModalProps> = ({
  isOpen,
  targetSlipId,
  onClose,
  onCreateGroup,
  onJoinGroup,
  onEnterCreatedGroup,
  onGroupJoined,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('create');
  const [groupName, setGroupName] = useState('');
  const [sealText, setSealText] = useState('卷');
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [createdGroup, setCreatedGroup] = useState<StudyGroup | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const codeInputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (isOpen) {
      setActiveTab('create');
      setGroupName('');
      setSealText('卷');
      setJoinCode('');
      setJoinError(null);
      setIsJoining(false);
      setCreatedGroup(null);
      setCopiedCode(false);
    }
  }, [isOpen, targetSlipId]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isJoining) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isJoining, onClose]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCreateSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!targetSlipId) return;
    const resolvedName = groupName.trim() || '新共讀書齋';
    const resolvedSeal = (sealText.trim() || resolvedName.charAt(0) || '卷').slice(0, 1);
    const created = onCreateGroup(targetSlipId, resolvedName, resolvedSeal);
    setCreatedGroup(created);
  };

  const handleJoinSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!targetSlipId || isJoining) return;
    const initialResult = onJoinGroup(targetSlipId, joinCode);

    if (initialResult.pending) {
      setIsJoining(true);
      setJoinError(null);
      try {
        const resolved = await initialResult.pending;
        if (!resolved.ok) {
          setJoinError(resolved.error ?? APP_COPY.groupModal.codeNotFoundError);
          return;
        }
        if (resolved.groupId) {
          onGroupJoined?.(resolved.groupId);
        }
        onClose();
      } finally {
        setIsJoining(false);
      }
      return;
    }

    if (!initialResult.ok) {
      setJoinError(initialResult.error ?? APP_COPY.groupModal.codeNotFoundError);
      return;
    }
    setJoinError(null);
    if (initialResult.groupId) {
      onGroupJoined?.(initialResult.groupId);
    }
    onClose();
  };

  const handleCopyCreatedCode = async () => {
    if (!createdGroup) return;
    try {
      await navigator.clipboard.writeText(createdGroup.code);
      setCopiedCode(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  const previewSeal = (sealText.trim() || groupName.trim().charAt(0) || '卷').slice(0, 1);

  return (
    <AnimatePresence>
      {isOpen && targetSlipId && (
        <motion.div
          key="group-action-modal-backdrop"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-night-ink/35 dark:bg-night-ink/65 backdrop-blur-[4px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="group-action-modal-title"
            className="relative w-full max-w-[460px] rounded-2xl bg-xuan-elevated dark:bg-night-slate border border-ink-deep/10 dark:border-ink-paper-light/15 shadow-xuan-float overflow-hidden"
            initial={{
              opacity: 0,
              scale: reduceMotion ? 1 : 0.94,
              y: reduceMotion ? 0 : 12,
            }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{
              opacity: 0,
              scale: reduceMotion ? 1 : 0.96,
              y: reduceMotion ? 0 : 6,
            }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
          >
            <div className="p-6 sm:p-7 space-y-5">
              {/* Header */}
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <h2
                    id="group-action-modal-title"
                    className="font-editorial text-lg sm:text-xl font-semibold tracking-tight text-ink-deep dark:text-ink-paper-light"
                  >
                    {createdGroup
                      ? '刻竹立群完成'
                      : activeTab === 'create'
                        ? APP_COPY.groupModal.createTab
                        : APP_COPY.groupModal.joinTab}
                  </h2>
                  <p className="text-sm text-ink-wash dark:text-ink-paper-light/70">
                    {createdGroup
                      ? '已將群組書名刻錄於竹簡，可分享代碼邀請書友共讀。'
                      : '在此空白竹簡刻上新群組，或輸入書友代碼加入共讀書院。'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="關閉群組視窗"
                  className="shrink-0 inline-flex items-center justify-center w-11 h-11 -mt-1.5 -mr-1.5 rounded-xl text-ink-wash dark:text-ink-paper-light/70 hover:bg-xuan-warm dark:hover:bg-night-elevated hover:text-ink-deep dark:hover:text-ink-paper-light transition-colors duration-150 tactile-press"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {createdGroup ? (
                /* Created Group Confirmation & Generated 6-Char Code */
                <div className="space-y-5">
                  <div className="rounded-xl bg-xuan-warm/65 dark:bg-night-elevated/75 border border-bamboo-deep/25 dark:border-bamboo-mid/25 p-5 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="inline-flex items-center justify-center w-11 h-11 rounded-[4px] bg-cinnabar dark:bg-cinnabar-soft text-xuan-elevated font-kaiti text-xl shrink-0 shadow-sm">
                        {createdGroup.sealText}
                      </span>
                      <div className="min-w-0">
                        <p className="font-kaiti text-lg font-medium text-ink-deep dark:text-ink-paper-light truncate">
                          {createdGroup.name}
                        </p>
                        <p className="text-xs text-ink-wash dark:text-ink-paper-light/65">
                          專屬共讀邀請代碼
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleCopyCreatedCode}
                      className="shrink-0 inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl bg-xuan-elevated dark:bg-night-slate border border-gold-radiant/45 text-ink-deep dark:text-ink-paper-light hover:border-gold-radiant transition-colors duration-150 tactile-press"
                    >
                      <span className="font-mono tabular-nums text-base font-semibold tracking-[0.16em]">
                        {createdGroup.code}
                      </span>
                      {copiedCode ? (
                        <Check className="w-4 h-4 text-pine-jade dark:text-highlight-celadon" />
                      ) : (
                        <Copy className="w-4 h-4 text-ink-wash dark:text-ink-paper-light/70" />
                      )}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl border border-ink-deep/15 dark:border-ink-paper-light/15 text-ink-deep dark:text-ink-paper-light/90 text-sm font-medium hover:bg-xuan-warm/80 dark:hover:bg-night-elevated transition-colors duration-150 tactile-press"
                    >
                      留在竹簡書案
                    </button>
                    {onEnterCreatedGroup && (
                      <button
                        type="button"
                        onClick={(event) => {
                          const rect = event.currentTarget.getBoundingClientRect();
                          const target = createdGroup;
                          onClose();
                          onEnterCreatedGroup(
                            target,
                            event.clientX || rect.left + rect.width / 2,
                            event.clientY || rect.top + rect.height / 2,
                          );
                        }}
                        className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-ink-deep dark:bg-bamboo-mid text-xuan-paper dark:text-night-ink text-sm font-medium hover:opacity-90 transition-opacity duration-150 tactile-press"
                      >
                        <span>踏入群組空島</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* Mode Switcher Tabs */}
                  <div
                    role="tablist"
                    aria-label="群組操作模式"
                    className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-xuan-warm/80 dark:bg-night-elevated border border-ink-deep/10 dark:border-ink-paper-light/10"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'create'}
                      onClick={() => {
                        setActiveTab('create');
                        setJoinError(null);
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-150 ${
                        activeTab === 'create'
                          ? 'bg-xuan-elevated dark:bg-night-slate text-ink-deep dark:text-ink-paper-light shadow-xuan-whisper'
                          : 'text-ink-wash dark:text-ink-paper-light/65 hover:text-ink-deep dark:hover:text-ink-paper-light'
                      }`}
                    >
                      <PlusCircle className="w-4 h-4" />
                      <span>{APP_COPY.groupModal.createTab}</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'join'}
                      onClick={() => {
                        setActiveTab('join');
                        setJoinError(null);
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-150 ${
                        activeTab === 'join'
                          ? 'bg-xuan-elevated dark:bg-night-slate text-ink-deep dark:text-ink-paper-light shadow-xuan-whisper'
                          : 'text-ink-wash dark:text-ink-paper-light/65 hover:text-ink-deep dark:hover:text-ink-paper-light'
                      }`}
                    >
                      <KeyRound className="w-4 h-4" />
                      <span>{APP_COPY.groupModal.joinTab}</span>
                    </button>
                  </div>

                  {activeTab === 'create' ? (
                    <form onSubmit={handleCreateSubmit} className="space-y-4">
                      {/* Group Name Field */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="new-group-name"
                          className="block text-sm font-medium text-ink-deep dark:text-ink-paper-light/90"
                        >
                          {APP_COPY.groupModal.groupNameLabel}
                        </label>
                        <input
                          ref={nameInputRef}
                          id="new-group-name"
                          type="text"
                          value={groupName}
                          onChange={(event) => setGroupName(event.target.value)}
                          placeholder={APP_COPY.groupModal.groupNamePlaceholder}
                          maxLength={14}
                          enterKeyHint="done"
                          autoFocus
                          className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-xuan-paper dark:bg-night-ink text-base font-kaiti text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist dark:placeholder:text-ink-mist/80 border border-ink-deep/15 dark:border-ink-paper-light/15 focus:bg-xuan-elevated dark:focus:bg-night-slate focus:border-gold-radiant focus:outline-none focus:ring-2 focus:ring-gold-radiant/25 transition-colors duration-150"
                        />
                      </div>

                      {/* Scholar Cinnabar Seal Field + Live Preview */}
                      <div className="space-y-2">
                        <label
                          htmlFor="new-group-seal"
                          className="block text-sm font-medium text-ink-deep dark:text-ink-paper-light/90"
                        >
                          {APP_COPY.groupModal.sealLabel}
                        </label>
                        <div className="flex items-center gap-3">
                          <input
                            id="new-group-seal"
                            type="text"
                            value={sealText}
                            onChange={(event) => setSealText(event.target.value.slice(0, 1))}
                            maxLength={1}
                            className="w-16 min-h-[46px] text-center rounded-xl bg-xuan-paper dark:bg-night-ink text-base font-kaiti text-ink-deep dark:text-ink-paper-light border border-ink-deep/15 dark:border-ink-paper-light/15 focus:bg-xuan-elevated dark:focus:bg-night-slate focus:border-gold-radiant focus:outline-none focus:ring-2 focus:ring-gold-radiant/25 transition-colors duration-150"
                          />

                          {/* Live Cinnabar Seal Stamp Preview */}
                          <div
                            aria-hidden="true"
                            className="inline-flex items-center justify-center w-11 h-11 rounded-[3px] bg-cinnabar dark:bg-cinnabar-soft text-xuan-elevated font-kaiti text-lg border border-cinnabar shadow-sm shrink-0"
                          >
                            {previewSeal}
                          </div>

                          {/* Quick Scholarly Seal Presets */}
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {SEAL_PRESETS.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setSealText(preset)}
                                className={`w-9 h-9 rounded-lg font-kaiti text-sm border transition-colors duration-150 tactile-press ${
                                  sealText === preset
                                    ? 'bg-cinnabar/15 dark:bg-cinnabar-soft/20 border-cinnabar/50 text-cinnabar dark:text-cinnabar-soft font-semibold'
                                    : 'bg-xuan-paper dark:bg-night-ink border-ink-deep/10 dark:border-ink-paper-light/15 text-ink-wash dark:text-ink-paper-light/75 hover:border-bamboo-deep/40'
                                }`}
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="pt-2">
                        <button
                          type="submit"
                          className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 rounded-xl bg-ink-deep dark:bg-bamboo-mid text-xuan-paper dark:text-night-ink text-sm font-medium hover:opacity-90 transition-opacity duration-150 tactile-press"
                        >
                          <span>{APP_COPY.groupModal.createSubmit}</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handleJoinSubmit} className="space-y-4">
                      {/* Join Group Code Input */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="join-group-code"
                          className="block text-sm font-medium text-ink-deep dark:text-ink-paper-light/90"
                        >
                          {APP_COPY.groupModal.joinCodeLabel}
                        </label>
                        <input
                          ref={codeInputRef}
                          id="join-group-code"
                          type="text"
                          value={joinCode}
                          onChange={(event) => {
                            setJoinCode(event.target.value.toUpperCase());
                            if (joinError) setJoinError(null);
                          }}
                          placeholder={APP_COPY.groupModal.joinCodePlaceholder}
                          autoCapitalize="characters"
                          autoCorrect="off"
                          spellCheck={false}
                          maxLength={10}
                          enterKeyHint="go"
                          autoFocus
                          className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-xuan-paper dark:bg-night-ink text-base font-mono uppercase tracking-[0.18em] text-ink-deep dark:text-ink-paper-light placeholder:text-ink-mist placeholder:tracking-normal placeholder:font-sans border border-ink-deep/15 dark:border-ink-paper-light/15 focus:bg-xuan-elevated dark:focus:bg-night-slate focus:border-gold-radiant focus:outline-none focus:ring-2 focus:ring-gold-radiant/25 transition-colors duration-150"
                        />
                        {joinError && (
                          <p
                            role="alert"
                            className="text-xs text-cinnabar dark:text-cinnabar-soft leading-relaxed pt-0.5"
                          >
                            {joinError}
                          </p>
                        )}
                      </div>

                      {/* Quick-Try Codes (JUAN88, INK2026, SHUYUAN + any 6-char code) */}
                      <div className="space-y-2 rounded-xl bg-xuan-warm/55 dark:bg-night-elevated/65 border border-ink-deep/10 dark:border-ink-paper-light/10 p-3.5">
                        <p className="text-xs text-ink-wash dark:text-ink-paper-light/70">
                          {APP_COPY.groupModal.availableCodesHint}，或輸入任意 6 碼英數共讀代碼：
                        </p>
                        <div className="flex items-center gap-2 flex-wrap">
                          {QUICK_TRY_CODES.map((sampleCode) => (
                            <button
                              key={sampleCode}
                              type="button"
                              onClick={() => {
                                setJoinCode(sampleCode);
                                setJoinError(null);
                                codeInputRef.current?.focus();
                              }}
                              className={`min-h-[36px] px-3 py-1 rounded-lg font-mono tabular-nums text-xs font-medium tracking-wider border transition-colors duration-150 tactile-press ${
                                joinCode.trim().toUpperCase() === sampleCode
                                  ? 'bg-gold-radiant/20 border-gold-radiant text-ink-deep dark:text-gold-glow'
                                  : 'bg-xuan-elevated dark:bg-night-slate border-ink-deep/15 dark:border-ink-paper-light/15 text-ink-deep dark:text-ink-paper-light/90 hover:border-gold-radiant/60'
                              }`}
                            >
                              {sampleCode}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="pt-1">
                        <button
                          type="submit"
                          disabled={isJoining}
                          className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 rounded-xl bg-ink-deep dark:bg-bamboo-mid text-xuan-paper dark:text-night-ink text-sm font-medium hover:opacity-90 disabled:opacity-55 transition-opacity duration-150 tactile-press"
                        >
                          <span>{isJoining ? '查詢雲端書院中⋯' : APP_COPY.groupModal.joinSubmit}</span>
                        </button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default GroupActionModal;
