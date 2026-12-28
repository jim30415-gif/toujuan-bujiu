import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useRealtimeSync } from './hooks/useRealtimeSync';
import { GroupIslandsPage } from './pages/GroupIslandsPage';
import { LandingScrollPage } from './pages/LandingScrollPage';
import { SubjectMindMapPage } from './pages/SubjectMindMapPage';
import type {
  MindMapLiveDelta,
  PeerActionKind,
  SceneView,
  StudyGroup,
  SubjectIsland,
  SubjectMindMap,
} from './types';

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
    remoteLiveStrokes,
    onlineMembers,
    autoConnectingRoomId,
    lastRemappedRoom,
    selfClientId,
    broadcastCursor,
    broadcastLiveDelta,
    updatePeerActivity,
    setLocalEditingNode,
    syncActiveSubjectNow,
    setActiveRoom,
  } = useRealtimeSync();

  const [view, setView] = useState<SceneView>(initialView);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [activeSubjectId, setActiveSubjectId] = useState<string | null>(null);

  // Synchronously resolve remapped room ID on the exact render frame a local room auto-links to Supabase
  const effectiveGroupId =
    lastRemappedRoom && activeGroupId === lastRemappedRoom.fromId
      ? lastRemappedRoom.toId
      : activeGroupId;

  useEffect(() => {
    if (lastRemappedRoom && activeGroupId === lastRemappedRoom.fromId) {
      setActiveGroupId(lastRemappedRoom.toId);
    }
  }, [activeGroupId, lastRemappedRoom]);

  const activeGroup = useMemo(
    () => workspace.groups.find((g) => g.id === effectiveGroupId) ?? null,
    [workspace.groups, effectiveGroupId],
  );

  const activeSubject = useMemo(
    () => activeGroup?.subjects.find((s) => s.id === activeSubjectId) ?? null,
    [activeGroup, activeSubjectId],
  );

  useEffect(() => {
    setActiveRoom(effectiveGroupId, activeSubjectId, activeSubject?.name ?? null);
  }, [effectiveGroupId, activeSubjectId, activeSubject?.name, setActiveRoom]);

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
    (
      updater: (prev: SubjectMindMap) => SubjectMindMap,
      options?: { readonly transient?: boolean },
    ) => {
      if (!effectiveGroupId || !activeSubjectId) return;
      updateSubjectMindMap(effectiveGroupId, activeSubjectId, updater, options);
    },
    [effectiveGroupId, activeSubjectId, updateSubjectMindMap],
  );

  const handleActiveLiveDelta = useCallback(
    (delta: MindMapLiveDelta) => {
      if (!effectiveGroupId || !activeSubjectId) return;
      broadcastLiveDelta(effectiveGroupId, activeSubjectId, delta);
    },
    [effectiveGroupId, activeSubjectId, broadcastLiveDelta],
  );

  const handleActivePeerActivity = useCallback(
    (activity: { readonly activeNodeId?: string | null; readonly action?: PeerActionKind }) => {
      if (!effectiveGroupId) return;
      updatePeerActivity(effectiveGroupId, activeSubjectId, {
        subjectName: activeSubject?.name ?? null,
        activeNodeId: activity.activeNodeId,
        action: activity.action,
      });
    },
    [effectiveGroupId, activeSubject?.name, activeSubjectId, updatePeerActivity],
  );

  const handleActiveEditingNode = useCallback(
    (nodeId: string | null) => {
      setLocalEditingNode(effectiveGroupId, activeSubjectId, nodeId);
    },
    [effectiveGroupId, activeSubjectId, setLocalEditingNode],
  );

  const handleManualSyncActiveSubject = useCallback(async (): Promise<{
    readonly ok: boolean;
    readonly message: string;
  }> => {
    if (!effectiveGroupId || !activeSubjectId) {
      return { ok: false, message: '目前未開啟白板' };
    }
    return syncActiveSubjectNow(effectiveGroupId, activeSubjectId);
  }, [effectiveGroupId, activeSubjectId, syncActiveSubjectNow]);

  const handlePublishActiveRoomToCollab = useCallback(async (): Promise<{
    readonly ok: boolean;
    readonly message: string;
  }> => {
    if (!effectiveGroupId) {
      return { ok: false, message: '目前未開啟共編空間' };
    }
    const res = await uploadGroupsToCollab({ groupIds: [effectiveGroupId] });
    if (res.ok && res.groups && res.groups.length > 0) {
      const first = res.groups[0];
      if (first.originalId !== first.id) {
        handleActiveGroupRemapped(first.originalId, first.id);
      }
      return {
        ok: true,
        message: res.message || '已上傳此空間至即時共編！',
      };
    }
    return {
      ok: false,
      message: res.error || '上傳至即時共編失敗，請檢查 Supabase 連線與登入狀態。',
    };
  }, [effectiveGroupId, handleActiveGroupRemapped, uploadGroupsToCollab]);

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
              key="scene-group"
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
                onlineMembers={onlineMembers}
                autoConnectingToCollab={autoConnectingRoomId === activeGroup.id}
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
                onlineMembers={onlineMembers}
                autoConnectingToCollab={autoConnectingRoomId === activeGroup.id}
                remoteCursors={remoteCursors}
                remoteLiveStrokes={remoteLiveStrokes}
                selfClientId={selfClientId}
                onCursorMove={broadcastCursor}
                onLiveDelta={handleActiveLiveDelta}
                onPeerActivityChange={handleActivePeerActivity}
                onLocalEditingNodeChange={handleActiveEditingNode}
                onManualSync={handleManualSyncActiveSubject}
                onPublishRoomToCollab={handlePublishActiveRoomToCollab}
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
