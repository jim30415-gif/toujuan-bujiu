import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useRealtimeSync } from './hooks/useRealtimeSync';
import { GroupIslandsPage } from './pages/GroupIslandsPage';
import { LandingScrollPage } from './pages/LandingScrollPage';
import { SubjectMindMapPage } from './pages/SubjectMindMapPage';
import type { SceneView, StudyGroup, SubjectIsland, SubjectMindMap } from './types';

export interface AppProps {
  readonly initialView?: SceneView;
}

const EASE_NODES: readonly [number, number, number, number] = [0.22, 1, 0.36, 1];

export const App: React.FC<AppProps> = ({ initialView = 'landing' }) => {
  const {
    workspace,
    addEmptyBambooSlip,
    createGroupOnSlip,
    createGroupDirect,
    updateGroupMeta,
    deleteGroup,
    joinGroupByCode,
    addSubjectIsland,
    updateSubjectMeta,
    deleteSubjectIsland,
    restoreSubjectIsland,
    updateSubjectIslandLayout,
    resetGroupIslandsLayout,
    updateSubjectMindMap,
    toggleCloudConnection,
    triggerCloudSync,
    uploadGroupsToCollab,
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

  // If the currently viewed group or subject disappeared remotely, gracefully step back
  useEffect(() => {
    if (view === 'group' && !activeGroup) {
      setView('landing');
    } else if (view === 'subject' && (!activeGroup || !activeSubject)) {
      setView(activeGroup ? 'group' : 'landing');
    }
  }, [view, activeGroup, activeSubject]);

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

  const handleActiveGroupRemapped = useCallback((oldId: string, newId: string) => {
    setActiveGroupId((prev) => (prev === oldId ? newId : prev));
  }, []);

  const handleEnterGroup = useCallback(
    (group: StudyGroup, _clientX: number, _clientY: number) => {
      setActiveGroupId(group.id);
      setActiveSubjectId(null);
      setView('group');
    },
    [],
  );

  const handleEnterSubject = useCallback(
    (subject: SubjectIsland, _clientX: number, _clientY: number) => {
      setActiveSubjectId(subject.id);
      setView('subject');
    },
    [],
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

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative w-full h-[100dvh] overflow-hidden bg-paper dark:bg-night-ink text-ink dark:text-ink-paper-light">
        <AnimatePresence mode="wait">
          {view === 'landing' && (
            <motion.div
              key="scene-landing"
              className="absolute inset-0 z-10 w-full h-full"
              initial={{ opacity: 0, transform: 'scale3d(0.985, 0.985, 1)' }}
              animate={{ opacity: 1, transform: 'scale3d(1, 1, 1)' }}
              exit={{ opacity: 0, transform: 'scale3d(0.99, 0.99, 1)' }}
              transition={{ duration: 0.2, ease: EASE_NODES }}
            >
              <LandingScrollPage
                groups={workspace.groups}
                cloud={workspace.cloud}
                darkMode={workspace.darkMode}
                onAddEmptySlip={addEmptyBambooSlip}
                onCreateGroupOnSlip={createGroupOnSlip}
                onCreateGroupDirect={createGroupDirect}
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
                onUploadToCollab={uploadGroupsToCollab}
                onActiveGroupRemapped={handleActiveGroupRemapped}
              />
            </motion.div>
          )}

          {view === 'group' && activeGroup && (
            <motion.div
              key={`scene-group-${activeGroup.id}`}
              className="absolute inset-0 z-10 w-full h-full"
              initial={{ opacity: 0, transform: 'scale3d(0.985, 0.985, 1)' }}
              animate={{ opacity: 1, transform: 'scale3d(1, 1, 1)' }}
              exit={{ opacity: 0, transform: 'scale3d(0.99, 0.99, 1)' }}
              transition={{ duration: 0.2, ease: EASE_NODES }}
            >
              <GroupIslandsPage
                group={activeGroup}
                groups={workspace.groups}
                cloud={workspace.cloud}
                darkMode={workspace.darkMode}
                onBackToLanding={handleBackToLanding}
                onAddSubject={addSubjectIsland}
                onUpdateSubjectMeta={updateSubjectMeta}
                onDeleteSubject={deleteSubjectIsland}
                onRestoreSubject={restoreSubjectIsland}
                onUpdateGroupMeta={updateGroupMeta}
                onDeleteGroup={handleDeleteGroup}
                onUpdateIslandLayout={updateSubjectIslandLayout}
                onResetIslandsLayout={resetGroupIslandsLayout}
                onEnterSubject={handleEnterSubject}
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
                onUploadToCollab={uploadGroupsToCollab}
                onActiveGroupRemapped={handleActiveGroupRemapped}
              />
            </motion.div>
          )}

          {view === 'subject' && activeGroup && activeSubject && (
            <motion.div
              key={`scene-subject-${activeSubject.id}`}
              className="absolute inset-0 z-10 w-full h-full"
              initial={{ opacity: 0, transform: 'scale3d(0.985, 0.985, 1)' }}
              animate={{ opacity: 1, transform: 'scale3d(1, 1, 1)' }}
              exit={{ opacity: 0, transform: 'scale3d(0.99, 0.99, 1)' }}
              transition={{ duration: 0.2, ease: EASE_NODES }}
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
      </div>
    </MotionConfig>
  );
};

export default App;
