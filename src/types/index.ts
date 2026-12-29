export type SceneView = 'landing' | 'group' | 'subject';

export type BranchDirection = 'top' | 'right' | 'bottom' | 'left';

export type MindMapTool = 'select' | 'marquee' | 'brush' | 'highlighter' | 'eraser' | 'connect';

export type PeerActionKind =
  | 'viewing'
  | 'selecting'
  | 'dragging'
  | 'editing'
  | 'resizing'
  | 'drawing';

export type RealtimeConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export interface CollaboratorPresence {
  readonly id: string;
  readonly clientId?: string;
  readonly name: string;
  readonly sealChar: string;
  readonly accentToken: 'cinnabar' | 'mineral-cyan' | 'pine-jade' | 'gold-radiant';
  readonly avatarUrl?: string;
  readonly isOnline?: boolean;
  readonly activeSubjectId?: string;
  readonly activeSubjectName?: string;
  readonly activeNodeId?: string | null;
  readonly activeAction?: PeerActionKind;
  readonly cursor?: {
    readonly x: number;
    readonly y: number;
  };
  readonly lastSeen: number;
}

export type PenStyle = 'fountain' | 'ball' | 'brush';

export interface PenSettings {
  readonly style: PenStyle;
  readonly size: number;
  readonly presets: readonly [number, number, number];
  readonly opacity: number; // 0.15 .. 1
  readonly pressureSensitivity: number; // 0 .. 1
  readonly tipSharpness: number; // 0 .. 1
  readonly stabilization: number; // 0 .. 1
  readonly autoStraightLine: boolean;
  readonly scribbleToErase: boolean;
  readonly highlighterOpacity: number; // 0.15 .. 0.85
  readonly highlighterSize: number; // 10 .. 44
  readonly highlighterAutoStraight: boolean;
}

export type FloatingOrbMode = 'expand' | 'toggle';
export type QuickSwitchTool = 'select' | 'brush' | 'highlighter' | 'eraser';

export interface FloatingOrbSettings {
  readonly visible: boolean;
  readonly mode: FloatingOrbMode;
  readonly pair: readonly [QuickSwitchTool, QuickSwitchTool];
  readonly x: number; // viewport ratio 0.04..0.96
  readonly y: number; // viewport ratio 0.12..0.92
}

export interface SyncedCloudSettings {
  readonly supabaseUrl?: string;
  readonly supabaseAnonKey?: string;
  readonly aiApiKey?: string;
  readonly aiApiBaseUrl?: string;
  readonly aiModel?: string;
  readonly updatedAt?: number;
}

export interface MindMapNode {
  readonly id: string;
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly parentId: string | null;
  readonly direction: BranchDirection | null;
  readonly fontSize: number;
  readonly textColor: string;
  readonly nodeColor?: string;
  readonly isRoot?: boolean;
  readonly width?: number;
  readonly height?: number;
  readonly userPositioned?: boolean;
  readonly offsetX?: number;
  readonly offsetY?: number;
  readonly branchLabel?: string;
  readonly branchColor?: string;
  readonly branchFontSize?: number;
  readonly branchLabelOffsetX?: number;
  readonly branchLabelOffsetY?: number;
  readonly updatedBy?: string;
}

export interface MindMapRelation {
  readonly id: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly label: string;
  readonly curveOffset: number;
  readonly color: string;
  readonly fontSize?: number;
  readonly controlOffsetX?: number;
  readonly controlOffsetY?: number;
  readonly labelOffsetX?: number;
  readonly labelOffsetY?: number;
}

export interface CanvasImageItem {
  readonly id: string;
  readonly src: string;
  readonly caption: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly driveFileId?: string;
  readonly driveAssetName?: string;
  readonly driveProvider?: CloudDriveProvider;
}

export interface StrokePoint {
  readonly x: number;
  readonly y: number;
  readonly pressure?: number;
  readonly tiltX?: number;
  readonly tiltY?: number;
  readonly t?: number;
}

export interface FreehandStroke {
  readonly id: string;
  readonly tool: 'brush' | 'highlighter';
  readonly color: string;
  readonly size: number;
  readonly points: readonly StrokePoint[];
  readonly penStyle?: PenStyle;
  readonly opacity?: number;
  readonly tipSharpness?: number;
  readonly pressureSensitivity?: number;
  readonly attachedNodeId?: string;
  readonly isStraightLine?: boolean;
}

export type NotebookPaperStyle = 'lined' | 'grid' | 'dot' | 'cornell' | 'blank';

export interface CanvasNoteBlock {
  readonly id: string;
  readonly title: string;
  readonly content: string;
  readonly cueContent?: string;
  readonly summaryContent?: string;
  readonly paperStyle: NotebookPaperStyle;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly fontSize?: number;
  readonly textColor?: string;
  readonly paperColor?: string;
}

export interface SubjectMindMap {
  readonly nodes: readonly MindMapNode[];
  readonly relations: readonly MindMapRelation[];
  readonly images: readonly CanvasImageItem[];
  readonly strokes: readonly FreehandStroke[];
  readonly notes?: readonly CanvasNoteBlock[];
}

export type SubjectBlobColorKey =
  | 'sage'
  | 'blue'
  | 'terracotta'
  | 'caramel'
  | 'lavender'
  | 'rose'
  | 'apricot'
  | 'butter'
  | 'matcha'
  | 'mint'
  | 'mistCyan'
  | 'periwinkle'
  | 'mauve'
  | 'coral'
  | 'sand'
  | 'slate';

export type SubjectBlobSizeKey = 'small' | 'medium' | 'large';

export type RoomIconKey = 'nodes' | 'book' | 'layers' | 'diamond' | 'orbit' | 'grid';

export interface SubjectIsland {
  readonly id: string;
  readonly name: string;
  readonly variantIndex: number; // 0..15 mapped cleanly to 16 Morandi blob colors
  readonly blobColor?: SubjectBlobColorKey;
  readonly blobSize?: SubjectBlobSizeKey;
  readonly position: {
    readonly x: number; // percentage 6..94
    readonly y: number; // percentage 12..88
  };
  readonly scale?: number; // legacy custom scale fallback
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly mindMap: SubjectMindMap;
}

export interface StudyGroup {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly isEmpty: boolean;
  readonly sealText: string;
  readonly themeColor?: string;
  readonly iconKey?: RoomIconKey;
  readonly syncOrigin?: 'local' | 'drive' | 'supabase' | 'backend';
  readonly createdAt: number;
  readonly members: readonly CollaboratorPresence[];
  readonly subjects: readonly SubjectIsland[];
}

export interface AuthUser {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly sealChar: string;
  readonly accentToken: CollaboratorPresence['accentToken'];
  readonly avatarUrl?: string;
  readonly token: string;
  readonly refreshToken?: string;
}

export interface RemoteCursor {
  readonly clientId?: string;
  readonly userId: string;
  readonly name: string;
  readonly sealChar: string;
  readonly accentToken: CollaboratorPresence['accentToken'];
  readonly avatarUrl?: string;
  readonly groupId: string;
  readonly subjectId: string;
  readonly x: number;
  readonly y: number;
  readonly activeNodeId?: string | null;
  readonly action?: PeerActionKind;
  readonly updatedAt: number;
}

export type MindMapLiveDelta =
  | {
      readonly kind: 'node-move';
      readonly updates: readonly { readonly id: string; readonly x: number; readonly y: number }[];
    }
  | {
      readonly kind: 'node-resize';
      readonly id: string;
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    }
  | {
      readonly kind: 'node-text';
      readonly id: string;
      readonly text: string;
    }
  | {
      readonly kind: 'stroke-live';
      readonly stroke: FreehandStroke | null;
    };

export interface RemoteLiveStroke {
  readonly clientId: string;
  readonly userId: string;
  readonly name: string;
  readonly accentToken: CollaboratorPresence['accentToken'];
  readonly subjectId: string;
  readonly stroke: FreehandStroke;
  readonly updatedAt: number;
}

/**
 * - 'personal-drive': Solo / self-study mode storing everything directly in the user's own
 *   Google Drive or synced local cloud-drive folder (zero Supabase usage).
 * - 'supabase': Plan A hybrid collaborative mode (Supabase Auth + Postgres + Realtime sync,
 *   paired with optional personal Cloud Drive as the large-asset vault for images & PDFs).
 * - 'backend': Self-hosted Node SQLite + WebSocket server.
 * - 'local': Browser-only localStorage offline mode.
 */
export type CloudBackendMode = 'personal-drive' | 'supabase' | 'backend' | 'local';

export type CloudDriveProvider = 'none' | 'local-folder' | 'google-drive';

export interface PersonalDriveState {
  readonly provider: CloudDriveProvider;
  readonly connected: boolean;
  readonly accountLabel: string;
  readonly userName?: string;
  readonly userEmail?: string;
  readonly userAvatar?: string;
  readonly tokenExpiresAt?: number | null;
  readonly folderName: string;
  readonly folderId: string;
  readonly googleClientId: string;
  readonly lastSavedAt: number | null;
  readonly archivedAssetCount: number;
  readonly autoArchiveAssets: boolean;
  readonly hasSavedFolderHandle?: boolean;
}

export interface CloudSyncState {
  readonly connected: boolean;
  readonly mode: CloudBackendMode;
  readonly providerName: string;
  readonly accountEmail: string;
  readonly user: AuthUser | null;
  readonly serverUrl: string;
  readonly supabaseUrl: string;
  readonly supabaseAnonKey: string;
  readonly geminiApiKey: string;
  readonly aiApiKey: string;
  readonly aiApiBaseUrl: string;
  readonly aiModel: string;
  readonly backendOnline: boolean;
  readonly aiBackendConfigured: boolean;
  readonly lastSyncedAt: number;
  readonly syncStatus: 'idle' | 'syncing' | 'synced' | 'offline' | 'error';
  readonly realtimeStatus?: RealtimeConnectionStatus;
  readonly activeTabCount: number;
  readonly onlinePeerCount: number;
  readonly demoCollabEnabled: boolean;
  readonly personalDrive: PersonalDriveState;
}

export type PortalTransitionMode = 'bamboo-gold-suction' | 'island-cloud-pierce';

export interface PortalTransitionState {
  readonly active: boolean;
  readonly mode: PortalTransitionMode;
  readonly label: string;
  readonly originX: number;
  readonly originY: number;
  readonly targetView: SceneView;
  readonly targetGroupId?: string;
  readonly targetSubjectId?: string;
}

export interface AuthActionResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly notice?: string;
}

export interface CollabUploadOptions {
  readonly groupIds?: readonly string[];
  readonly fromGoogleDrive?: boolean;
  readonly onProgress?: (status: string) => void;
}

export interface CollabUploadedGroupSummary {
  readonly originalId: string;
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly action: 'created' | 'updated';
  readonly codeChanged?: boolean;
  readonly subjectCount: number;
}

export interface CollabUploadResult {
  readonly ok: boolean;
  readonly uploadedGroups: number;
  readonly uploadedSubjects: number;
  readonly groups?: readonly CollabUploadedGroupSummary[];
  readonly message?: string;
  readonly error?: string;
}

export interface SupabaseTestResult {
  readonly ok: boolean;
  readonly tablesReady: boolean;
  readonly emailConfirmEnabled?: boolean;
  readonly googleOAuthEnabled?: boolean;
  readonly message: string;
}

export interface DriveAssetArchiveResult {
  readonly ok: boolean;
  readonly provider: CloudDriveProvider;
  readonly fileId?: string;
  readonly fileName: string;
  readonly folderPath: string;
  readonly error?: string;
}

export interface CloudConfigPatch {
  readonly mode?: CloudBackendMode;
  readonly serverUrl?: string;
  readonly supabaseUrl?: string;
  readonly supabaseAnonKey?: string;
  readonly geminiApiKey?: string;
  readonly aiApiKey?: string;
  readonly aiApiBaseUrl?: string;
  readonly aiModel?: string;
  readonly googleClientId?: string;
  readonly autoArchiveAssets?: boolean;
}

export interface AppWorkspaceState {
  readonly groups: readonly StudyGroup[];
  readonly cloud: CloudSyncState;
  readonly darkMode: boolean;
  readonly updatedAt: number;
}
