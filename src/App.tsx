import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { GoldenPortalOverlay } from './components/GoldenPortalOverlay';
import { usePortalTransition } from './hooks/usePortalTransition';
import { useRealtimeSync } from './hooks/useRealtimeSync';
import { GroupIslandsPage } from './pages/GroupIslandsPage';
import { LandingScrollPage } from './pages/LandingScrollPage';
import { SubjectMindMapPage } from './pages/SubjectMindMapPage';
import type { SceneView, StudyGroup, SubjectIsland, SubjectMindMap } from './types';

export interface AppProps {
  readonly initialView?: SceneView;
}

const EASE_OUT_STRONG: readonly [number, number, number, number] = [0.23, 1, 0.32, 1];
const EASE_SUCTION_IN: readonly [number, number, number, number] = [0.38, 0, 0.16, 1];

export const App: React.FC<AppProps> = ({ initialView = 'landing' }) => {
  const {
    workspace,
    addEmptyBambooSlip,
    createGroupOnSlip,
    deleteGroup,
    joinGroupByCode,
    addSubjectIsland,
    updateSubjectIslandLayout,
    resetGroupIslandsLayout,
    updateSubjectMindMap,
    toggleCloudConnection,
    triggerCloudSync,
    toggleDarkMode,
    toggleDemoCollab,
    exportWorkspaceBackup,
    registerAccount,
    loginAccount,
    loginWithGoogleSupabase,
    logoutAccount,
    saveCloudConfig,
    testSupabaseProject,
    bindLocalCloudFolder,
    reconnectSavedLocalFolder,
    bindGoogleDriveWithOAuth,
    bindGoogleDriveWithToken,
    unbindCloudDrive,
    saveNowToCloudDrive,
    reloadFromCloudDrive,
    archiveAssetToCloudDrive,
    remoteCursors,
    broadcastCursor,
    setActiveRoom,
  } = useRealtimeSync();

  const { portal, triggerPortal } = usePortalTransition();
  const [view, setView] = useState<SceneView>(initialView);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [activeSubjectId, setActiveSubjectId] = useState<string | null>(null);

  useEffect(() => {
    setActiveRoom(activeGroupId, activeSubjectId);
  }, [activeGroupId, activeSubjectId, setActiveRoom]);

  const activeGroup = useMemo(
    () => workspace.groups.find((g) => g.id === activeGroupId) ?? null,
    [workspace.groups, activeGroupId],
  );

  const activeSubject = useMemo(
    () => activeGroup?.subjects.find((s) => s.id === activeSubjectId) ?? null,
    [activeGroup, activeSubjectId],
  );

  const handleDeleteGroup = useCallback(
    (groupId: string) => {
      deleteGroup(groupId);
      if (activeGroupId === groupId) {
        setActiveGroupId(null);
        setActiveSubjectId(null);
        setView('landing');
      }
    },
    [activeGroupId, deleteGroup],
  );

  const handleEnterGroup = useCallback(
    (group: StudyGroup, clientX: number, clientY: number) => {
      triggerPortal({
        mode: 'bamboo-gold-suction',
        label: group.name,
        clientX,
        clientY,
        targetView: 'group',
        targetGroupId: group.id,
        onMidpointSwitch: () => {
          setActiveGroupId(group.id);
          setActiveSubjectId(null);
          setView('group');
        },
      });
    },
    [triggerPortal],
  );

  const handleEnterSubject = useCallback(
    (subject: SubjectIsland, clientX: number, clientY: number) => {
      triggerPortal({
        mode: 'island-cloud-pierce',
        label: subject.name,
        clientX,
        clientY,
        targetView: 'subject',
        targetGroupId: activeGroupId ?? undefined,
        targetSubjectId: subject.id,
        onMidpointSwitch: () => {
          setActiveSubjectId(subject.id);
          setView('subject');
        },
      });
    },
    [activeGroupId, triggerPortal],
  );

  const handleBackToLanding = useCallback(() => {
    setActiveSubjectId(null);
    setView('landing');
  }, []);

  const handleBackToGroup = useCallback(() => {
    setActiveSubjectId(null);
    setView('group');
  }, []);

  const handleUpdateActiveMindMap = useCallback(
    (updater: (prev: SubjectMindMap) => SubjectMindMap) => {
      if (!activeGroupId || !activeSubjectId) return;
      updateSubjectMindMap(activeGroupId, activeSubjectId, updater);
    },
    [activeGroupId, activeSubjectId, updateSubjectMindMap],
  );

  const isBambooDollyActive =
    portal.active && portal.mode === 'bamboo-gold-suction' && portal.targetView === 'group';
  const isIslandCloudFlyActive =
    portal.active && portal.mode === 'island-cloud-pierce' && portal.targetView === 'subject';

  const portalOrigin = `${portal.originX}% ${portal.originY}%`;

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={[
          'relative w-full h-[100dvh] overflow-hidden xuan-rice-paper text-ink-deep dark:text-ink-paper-light',
          portal.active ? 'portal-in-flight' : '',
        ].join(' ')}
      >
        <AnimatePresence mode="sync">
          {view === 'landing' && (
            <motion.div
              key="scene-landing"
              className="absolute inset-0 z-10 w-full h-full"
              style={{
                transformOrigin: isBambooDollyActive ? portalOrigin : '50% 50%',
                willChange: portal.active ? 'transform, opacity' : 'auto',
              }}
              initial={{ opacity: 0, transform: 'scale3d(1, 1, 1)' }}
              animate={
                isBambooDollyActive
                  ? {
                      // Phase 1 (0-680ms): calm magnetic anticipation (1 -> 1.06) while carved text ignites gold
                      // Phase 2 (620-1560ms): silky compositor-only origin-locked dolly-in (1.06 -> 3.4), ZERO blur!
                      transform: [
                        'scale3d(1, 1, 1)',
                        'scale3d(1.06, 1.06, 1)',
                        'scale3d(3.4, 3.4, 1)',
                      ],
                      opacity: [1, 1, 0.14],
                    }
                  : {
                      transform: 'scale3d(1, 1, 1)',
                      opacity: 1,
                    }
              }
              exit={
                isBambooDollyActive
                  ? {
                      opacity: 0,
                      transform: 'scale3d(3.65, 3.65, 1)',
                      transition: { duration: 0.28, ease: EASE_OUT_STRONG },
                    }
                  : {
                      opacity: 0,
                      transition: { duration: 0.14, ease: EASE_OUT_STRONG },
                    }
              }
              transition={
                isBambooDollyActive
                  ? {
                      duration: 1.56,
                      times: [0, 0.42, 1],
                      ease: [EASE_OUT_STRONG, EASE_SUCTION_IN],
                    }
                  : { duration: 0.16, ease: EASE_OUT_STRONG }
              }
            >
              <LandingScrollPage
                groups={workspace.groups}
                cloud={workspace.cloud}
                darkMode={workspace.darkMode}
                isPortalActive={portal.active}
                onAddEmptySlip={addEmptyBambooSlip}
                onCreateGroupOnSlip={createGroupOnSlip}
                onDeleteGroup={handleDeleteGroup}
                onJoinGroupByCode={joinGroupByCode}
                onEnterGroup={handleEnterGroup}
                onToggleCloud={toggleCloudConnection}
                onTriggerCloudSync={triggerCloudSync}
                onToggleDemoCollab={toggleDemoCollab}
                onExportBackup={exportWorkspaceBackup}
                onToggleDarkMode={toggleDarkMode}
                onAuthRegister={registerAccount}
                onAuthLogin={loginAccount}
                onAuthGoogleLogin={loginWithGoogleSupabase}
                onAuthLogout={logoutAccount}
                onSaveCloudConfig={saveCloudConfig}
                onTestSupabase={testSupabaseProject}
                onBindLocalFolder={bindLocalCloudFolder}
                onReconnectSavedLocalFolder={reconnectSavedLocalFolder}
                onBindGoogleDriveOAuth={bindGoogleDriveWithOAuth}
                onBindGoogleDriveToken={bindGoogleDriveWithToken}
                onUnbindDrive={unbindCloudDrive}
                onSaveNowToDrive={saveNowToCloudDrive}
                onReloadFromDrive={reloadFromCloudDrive}
              />
            </motion.div>
          )}

          {view === 'group' && activeGroup && (
            <motion.div
              key={`scene-group-${activeGroup.id}`}
              className="absolute inset-0 z-10 w-full h-full"
              style={{
                transformOrigin: isIslandCloudFlyActive ? portalOrigin : '50% 50%',
                willChange: portal.active ? 'transform, opacity' : 'auto',
              }}
              initial={
                isBambooDollyActive
                  ? {
                      opacity: 0,
                      transform: 'scale3d(0.96, 0.96, 1)',
                    }
                  : {
                      opacity: 0,
                      transform: 'scale3d(1, 1, 1)',
                    }
              }
              animate={
                isIslandCloudFlyActive
                  ? {
                      // Silky 1.45s compositor-only origin-locked fly-in through 5 Xuan cloud layers (ZERO blur!)
                      transform: ['scale3d(1, 1, 1)', 'scale3d(2.8, 2.8, 1)'],
                      opacity: [1, 0.14],
                    }
                  : {
                      transform: 'scale3d(1, 1, 1)',
                      opacity: 1,
                    }
              }
              exit={
                isIslandCloudFlyActive
                  ? {
                      opacity: 0,
                      transform: 'scale3d(3.05, 3.05, 1)',
                      transition: { duration: 0.34, ease: EASE_OUT_STRONG },
                    }
                  : {
                      opacity: 0,
                      transition: { duration: 0.14, ease: EASE_OUT_STRONG },
                    }
              }
              transition={
                isIslandCloudFlyActive
                  ? { duration: 1.45, ease: EASE_SUCTION_IN }
                  : isBambooDollyActive
                    ? { duration: 0.46, ease: EASE_OUT_STRONG }
                    : { duration: 0.16, ease: EASE_OUT_STRONG }
              }
            >
              <GroupIslandsPage
                group={activeGroup}
                cloud={workspace.cloud}
                onBackToLanding={handleBackToLanding}
                onAddSubject={addSubjectIsland}
                onUpdateIslandLayout={updateSubjectIslandLayout}
                onResetIslandsLayout={resetGroupIslandsLayout}
                onEnterSubject={handleEnterSubject}
              />
            </motion.div>
          )}

          {view === 'subject' && activeGroup && activeSubject && (
            <motion.div
              key={`scene-subject-${activeSubject.id}`}
              className="absolute inset-0 z-10 w-full h-full"
              style={{
                willChange: portal.active ? 'transform, opacity' : 'auto',
              }}
              initial={
                isIslandCloudFlyActive
                  ? {
                      opacity: 0,
                      transform: 'scale3d(0.97, 0.97, 1)',
                    }
                  : {
                      opacity: 0,
                      transform: 'scale3d(1, 1, 1)',
                    }
              }
              animate={{
                opacity: 1,
                transform: 'scale3d(1, 1, 1)',
              }}
              exit={{
                opacity: 0,
                transition: { duration: 0.14, ease: EASE_OUT_STRONG },
              }}
              transition={
                isIslandCloudFlyActive
                  ? { duration: 0.46, ease: EASE_OUT_STRONG }
                  : { duration: 0.16, ease: EASE_OUT_STRONG }
              }
            >
              <SubjectMindMapPage
                group={activeGroup}
                subject={activeSubject}
                cloud={workspace.cloud}
                remoteCursors={remoteCursors}
                onCursorMove={broadcastCursor}
                onSaveCloudConfig={saveCloudConfig}
                onArchiveAssetToDrive={archiveAssetToCloudDrive}
                onBackToGroup={handleBackToGroup}
                onUpdateMindMap={handleUpdateActiveMindMap}
              />
            </motion.div>
          )}
        </AnimatePresence>

        <GoldenPortalOverlay portal={portal} />
      </div>
    </MotionConfig>
  );
};

export default App;
