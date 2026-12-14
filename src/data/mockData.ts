import mountainStudyArt from '../assets/ink-mountain-study.jpg?inline';
import lotusBambooArt from '../assets/ink-lotus-bamboo.jpg?inline';
import type {
  AppWorkspaceState,
  CollaboratorPresence,
  StudyGroup,
  SubjectMindMap,
} from '../types';

export const MAX_SUBJECT_ISLANDS = 15;

export const APP_COPY = {
  brandName: '偷卷不揪',
  brandSubtitle: '宣紙水墨共讀心智圖書院',
  defaultRootNodeText: '請輸入文本',
  defaultChildNodeText: '新分支節點',
  defaultRelationLabel: '點擊添加關聯說明',
  cloudModal: {
    title: '青雲書庫 · 雲端即時同步',
    subtitle: '串聯跨裝置與共讀書友的即時同步畫布',
    connectBtn: '連結雲端書庫',
    disconnectBtn: '中斷雲端同步',
    syncNowBtn: '立即同步書卷',
    connectedBadge: '即時同步中',
    disconnectedBadge: '本機離線暫存',
    exportBackupBtn: '匯出全書院備份 JSON',
    demoCollabLabel: '開啟書友共編演示（模擬多人游標與即時更新）',
    tabSyncHint: '同時在另一個分頁開啟本應用，新增竹簡、空島或編輯心智圖皆會毫秒級即時同步。',
  },
  groupModal: {
    createTab: '新建共讀群組',
    joinTab: '代碼加入群組',
    groupNameLabel: '群組書名',
    groupNamePlaceholder: '例：期末微積分偷卷小隊',
    sealLabel: '朱印一字',
    createSubmit: '刻竹立群',
    joinCodeLabel: '輸入書友群組代碼',
    joinCodePlaceholder: '例：JUAN88 或 INK2026',
    joinSubmit: '憑碼入群',
    availableCodesHint: '可試用公開書院代碼：JUAN88、INK2026、MOXUE9',
    codeNotFoundError: '找不到對應的群組代碼，請確認是否輸入正確（試試 JUAN88 或 INK2026）。',
  },
  islandScene: {
    backToScroll: '收卷返案',
    copyCode: '複製代碼',
    copiedCode: '已複製代碼',
    addSubjectTooltip: '執墨添島（新增科目）',
    maxReachedNotice: '書院空島已達上限（15 / 15 座），請先整理既有科目。',
    createSubjectTitle: '執小墨筆 · 浮起新科目空島',
    subjectNameLabel: '科目名稱',
    subjectNamePlaceholder: '例：演算法導論、現代文學、有機化學',
    islandStyleLabel: '水墨空島景致',
    autoStyleLabel: '依序自動配景',
    createSubjectSubmit: '落墨起島',
    emptyIslandsPrompt: '點擊右下角小墨筆，讓第一座科目空島從雲霧中扶起',
    nodesUnit: '個心智節點',
    islandsCountLabel: '座空島',
  },
  mindMapScene: {
    backToIslands: '乘舟返島',
    tools: {
      select: '選取拖曳',
      brush: '毛筆註記',
      highlighter: '螢光標記',
      eraser: '橡皮擦',
      connect: '關聯線',
      addImage: '增添圖像',
      exportPdf: '匯出 PDF',
      importPdf: '匯入 PDF · AI 生成',
      undo: '復原',
      clearInk: '清除筆跡',
      recenter: '回中定位',
      deleteSelected: '刪除選取',
    },
    connectHintSource: '關聯模式：請點擊第一個分支節點作為起點',
    connectHintTarget: '已選定起點，請點擊另一個分支節點完成關聯線',
    imageModal: {
      title: '裱裝入畫 · 增添圖像至白板',
      uploadLabel: '從本機上傳圖片（PNG / JPG / WebP）',
      galleryTitle: '或選用館藏水墨插畫',
      captionLabel: '畫框題跋（可留空）',
      captionPlaceholder: '例：第三章重點結構示意圖',
      insertBtn: '裝框入卷',
    },
    pdfImportModal: {
      title: '匯入 PDF · AI 智慧生成心智圖',
      subtitle: '上傳講義或論文 PDF，自動萃取章節脈絡、關鍵節點與跨分支關聯線',
      uploadCta: '選擇 PDF 檔案',
      orTrySample: '或直接試用內建講義 PDF 範例',
      generatingLabel: '正在研讀文獻、梳理脈絡並落墨構圖⋯',
      applyBtn: '套用至目前科目白板',
    },
    exportSuccessToast: '已匯出高解析正楷心智圖 PDF',
  },
} as const;

export interface InkColorOption {
  readonly id: string;
  readonly name: string;
  readonly hex: string;
  readonly swatchClass: string;
}

export const INK_TEXT_COLORS: readonly InkColorOption[] = [
  { id: 'ink-deep', name: '松煙濃墨', hex: '#1E1D1B', swatchClass: 'bg-ink-deep' },
  { id: 'cinnabar', name: '硃砂印紅', hex: '#B33A2B', swatchClass: 'bg-cinnabar' },
  { id: 'mineral-cyan', name: '石青黛藍', hex: '#346273', swatchClass: 'bg-mineral-cyan' },
  { id: 'pine-jade', name: '松柏蒼綠', hex: '#3B6B52', swatchClass: 'bg-pine-jade' },
  { id: 'ochre-warm', name: '赭石古褐', hex: '#8C5332', swatchClass: 'bg-ochre-warm' },
  { id: 'gold-deep', name: '泥金微光', hex: '#9E731F', swatchClass: 'bg-gold-deep' },
  { id: 'wisteria-ink', name: '煙紫墨韻', hex: '#5A466B', swatchClass: 'bg-wisteria-ink' },
];

export const HIGHLIGHTER_COLORS: readonly InkColorOption[] = [
  { id: 'canary', name: '鵝黃螢光', hex: 'rgba(247, 227, 140, 0.52)', swatchClass: 'bg-highlight-canary' },
  { id: 'celadon', name: '淺碧螢光', hex: 'rgba(184, 223, 200, 0.52)', swatchClass: 'bg-highlight-celadon' },
  { id: 'peach', name: '淡桃螢光', hex: 'rgba(246, 198, 184, 0.52)', swatchClass: 'bg-highlight-peach' },
  { id: 'sky', name: '天青螢光', hex: 'rgba(184, 217, 234, 0.52)', swatchClass: 'bg-highlight-sky' },
];

export const FONT_SIZE_OPTIONS: readonly number[] = [14, 16, 18, 22, 26, 32, 36];

export const BRUSH_SIZE_OPTIONS: readonly { readonly label: string; readonly size: number }[] = [
  { label: '細毫', size: 2.5 },
  { label: '中鋒', size: 4.5 },
  { label: '重墨', size: 8 },
];

export interface IslandVariantMeta {
  readonly index: number;
  readonly poemName: string;
  readonly motif: string;
}

export const ISLAND_VARIANTS: readonly IslandVariantMeta[] = [
  { index: 0, poemName: '松亭雲崖', motif: '古松與觀雲小亭' },
  { index: 1, poemName: '飛瀑疊嶂', motif: '雙峰垂瀑與雲根' },
  { index: 2, poemName: '竹篁幽舍', motif: '翠竹林與書齋簷角' },
  { index: 3, poemName: '七層文塔', motif: '凌霄文筆寶塔' },
  { index: 4, poemName: '虹橋溪嶼', motif: '石拱小橋跨雲澗' },
  { index: 5, poemName: '寒梅孤峰', motif: '峭壁老梅與淡月' },
  { index: 6, poemName: '藏書飛閣', motif: '重簷書閣懸雲海' },
  { index: 7, poemName: '鶴棲仙坪', motif: '仙鶴松枝平頂崖' },
  { index: 8, poemName: '千階雲梯', motif: '盤山石階與山門' },
  { index: 9, poemName: '荷風水榭', motif: '浮洲荷池與水榭' },
  { index: 10, poemName: '丹桂圓門', motif: '月洞石門與桂影' },
  { index: 11, poemName: '觀星古臺', motif: '高臺渾儀望星雲' },
  { index: 12, poemName: '雙峰連棧', motif: '懸空索橋連雙峰' },
  { index: 13, poemName: '柳岸扁舟', motif: '垂柳煙波渡口洲' },
  { index: 14, poemName: '墨韻筆架', motif: '五峰筆架山文脈' },
];

// Curated harmonious organic positions for up to 15 floating islands (% coordinates)
export const ISLAND_SLOTS: readonly { readonly x: number; readonly y: number }[] = [
  { x: 50, y: 46 },
  { x: 24, y: 36 },
  { x: 76, y: 35 },
  { x: 33, y: 69 },
  { x: 68, y: 68 },
  { x: 14, y: 62 },
  { x: 86, y: 60 },
  { x: 38, y: 21 },
  { x: 63, y: 21 },
  { x: 50, y: 78 },
  { x: 16, y: 22 },
  { x: 84, y: 21 },
  { x: 22, y: 81 },
  { x: 78, y: 81 },
  { x: 50, y: 18 },
];

export interface GalleryArtwork {
  readonly id: string;
  readonly title: string;
  readonly src: string;
  readonly caption: string;
}

export const GALLERY_ARTWORKS: readonly GalleryArtwork[] = [
  {
    id: 'art-mountain-study',
    title: '雲松書亭圖',
    src: mountainStudyArt,
    caption: '松風書院 · 山水心境示意',
  },
  {
    id: 'art-lotus-bamboo',
    title: '墨竹青荷圖',
    src: lotusBambooArt,
    caption: '虛懷若竹 · 清明筆記範式',
  },
];

export interface SamplePdfPreset {
  readonly id: string;
  readonly filename: string;
  readonly title: string;
  readonly pages: number;
  readonly rawText: string;
}

export const SAMPLE_PDF_PRESETS: readonly SamplePdfPreset[] = [
  {
    id: 'pdf-algorithms',
    filename: '資料結構與演算法_期中總複習講義.pdf',
    title: '資料結構與演算法核心脈絡',
    pages: 18,
    rawText: `資料結構與演算法核心脈絡
一、線性結構與抽象型別
- 陣列與連續記憶體：隨機存取 O(1)，插入刪除 O(n)
- 鏈結串列：動態配置節點，指標維護首尾
- 堆疊與佇列：LIFO 遞迴呼叫堆疊，FIFO 廣度優先搜尋
二、樹狀與平衡搜尋結構
- 二元搜尋樹 BST：中序遍歷為遞增序列
- 紅黑樹與 AVL 樹：旋轉維持 O(log n) 樹高
- 堆積 Heap：優先佇列與堆積排序實作
三、圖論遍歷與最短路徑
- DFS 與拓撲排序：偵測有向圖環路
- BFS 與無權最短路徑：逐層擴散距離
- Dijkstra 與動態規劃：貪婪鬆弛與最優子結構
四、複雜度與分治策略
- 主定理 Master Theorem：快速估算遞迴時間
- 動態規劃 DP：狀態轉移方程與重疊子問題記憶化`,
  },
  {
    id: 'pdf-cognitive',
    filename: '認知心理學_記憶與學習策略.pdf',
    title: '高效記憶與認知學習策略',
    pages: 12,
    rawText: `高效記憶與認知學習策略
一、注意力與工作記憶
- 選擇性注意：過濾干擾刺激提升編碼品質
- 組塊化 Chunking：將零散概念打包擴大記憶容量
二、長期記憶鞏固機制
- 間隔重複 Spaced Repetition：對抗艾賓浩斯遺忘曲線
- 提取練習 Retrieval Practice：主動回想勝過被動重讀
三、深度精緻化編碼
- 雙碼理論：文字語意與空間圖像並存強化連結
- 費曼學習法：以簡潔口語教導他人檢驗盲點
四、後設認知與共讀效應
- 自我監控：評估理解深度調整複習節奏
- 同儕互評：透過提問與思辨補足觀點盲區`,
  },
];

export const DEFAULT_COLLABORATORS: readonly CollaboratorPresence[] = [
  {
    id: 'user-self',
    name: '清風書生（我）',
    sealChar: '卷',
    accentToken: 'cinnabar',
    lastSeen: Date.now(),
  },
  {
    id: 'peer-lin',
    name: '林墨涵',
    sealChar: '墨',
    accentToken: 'mineral-cyan',
    lastSeen: Date.now() - 4000,
  },
  {
    id: 'peer-su',
    name: '蘇硯青',
    sealChar: '硯',
    accentToken: 'pine-jade',
    lastSeen: Date.now() - 12000,
  },
];

export function createBlankSubjectMindMap(): SubjectMindMap {
  return {
    nodes: [
      {
        id: 'node-root',
        text: APP_COPY.defaultRootNodeText,
        x: 0,
        y: 0,
        parentId: null,
        direction: null,
        fontSize: 24,
        textColor: '#1E1D1B',
        isRoot: true,
      },
    ],
    relations: [],
    images: [],
    strokes: [],
  };
}

const DEMO_MINDMAP_ALGO: SubjectMindMap = {
  nodes: [
    {
      id: 'root-algo',
      text: '資料結構與演算法',
      x: 0,
      y: 0,
      parentId: null,
      direction: null,
      fontSize: 26,
      textColor: '#1E1D1B',
      isRoot: true,
    },
    {
      id: 'n-right-1',
      text: '圖論最短路徑',
      x: 270,
      y: -95,
      parentId: 'root-algo',
      direction: 'right',
      fontSize: 18,
      textColor: '#346273',
    },
    {
      id: 'n-right-2',
      text: '動態規劃狀態轉移',
      x: 270,
      y: 95,
      parentId: 'root-algo',
      direction: 'right',
      fontSize: 18,
      textColor: '#B33A2B',
    },
    {
      id: 'n-left-1',
      text: '平衡二元搜尋樹',
      x: -270,
      y: -85,
      parentId: 'root-algo',
      direction: 'left',
      fontSize: 18,
      textColor: '#3B6B52',
    },
    {
      id: 'n-left-2',
      text: '雜湊表碰撞處理',
      x: -270,
      y: 85,
      parentId: 'root-algo',
      direction: 'left',
      fontSize: 18,
      textColor: '#8C5332',
    },
    {
      id: 'n-top-1',
      text: '時間複雜度漸近分析',
      x: 0,
      y: -175,
      parentId: 'root-algo',
      direction: 'top',
      fontSize: 18,
      textColor: '#1E1D1B',
    },
    {
      id: 'n-bottom-1',
      text: '期末必考手寫題型',
      x: 0,
      y: 175,
      parentId: 'root-algo',
      direction: 'bottom',
      fontSize: 18,
      textColor: '#9E731F',
    },
  ],
  relations: [
    {
      id: 'rel-1',
      sourceId: 'n-right-1',
      targetId: 'n-right-2',
      label: '鬆弛遞迴皆屬最優子結構',
      curveOffset: -115,
      color: '#B33A2B',
    },
    {
      id: 'rel-2',
      sourceId: 'n-left-1',
      targetId: 'n-top-1',
      label: '樹高決定 O(log n)',
      curveOffset: -64,
      color: '#346273',
    },
  ],
  images: [
    {
      id: 'img-study-1',
      src: mountainStudyArt,
      caption: '雲松書亭 · 靜心推導草圖',
      x: 425,
      y: -265,
      width: 210,
      height: 158,
    },
  ],
  strokes: [],
};

const DEMO_MINDMAP_CALC: SubjectMindMap = {
  nodes: [
    {
      id: 'root-calc',
      text: '高等微積分重點',
      x: 0,
      y: 0,
      parentId: null,
      direction: null,
      fontSize: 26,
      textColor: '#1E1D1B',
      isRoot: true,
    },
    {
      id: 'c-1',
      text: 'ε-δ 極限定義',
      x: -255,
      y: -92,
      parentId: 'root-calc',
      direction: 'left',
      fontSize: 18,
      textColor: '#346273',
    },
    {
      id: 'c-2',
      text: '均勻連續與緊緻性',
      x: -255,
      y: 92,
      parentId: 'root-calc',
      direction: 'left',
      fontSize: 18,
      textColor: '#3B6B52',
    },
    {
      id: 'c-3',
      text: '泰勒展開與餘項估計',
      x: 260,
      y: 0,
      parentId: 'root-calc',
      direction: 'right',
      fontSize: 18,
      textColor: '#B33A2B',
    },
  ],
  relations: [
    {
      id: 'rel-c-1',
      sourceId: 'c-1',
      targetId: 'c-2',
      label: '閉區間連續必均勻連續',
      curveOffset: 68,
      color: '#346273',
    },
  ],
  images: [],
  strokes: [],
};

export const INITIAL_GROUPS: readonly StudyGroup[] = [
  {
    id: 'grp-cs-finals',
    code: 'JUAN88',
    name: '資工期末偷卷團',
    isEmpty: false,
    sealText: '卷',
    createdAt: Date.now() - 86400000 * 5,
    members: DEFAULT_COLLABORATORS,
    subjects: [
      {
        id: 'subj-algo',
        name: '演算法導論',
        variantIndex: 0,
        position: ISLAND_SLOTS[0],
        createdAt: Date.now() - 86400000 * 4,
        updatedAt: Date.now() - 3600000,
        mindMap: DEMO_MINDMAP_ALGO,
      },
      {
        id: 'subj-calc',
        name: '高等微積分',
        variantIndex: 1,
        position: ISLAND_SLOTS[1],
        createdAt: Date.now() - 86400000 * 3,
        updatedAt: Date.now() - 7200000,
        mindMap: DEMO_MINDMAP_CALC,
      },
      {
        id: 'subj-os',
        name: '作業系統核心',
        variantIndex: 3,
        position: ISLAND_SLOTS[2],
        createdAt: Date.now() - 86400000 * 2,
        updatedAt: Date.now() - 10800000,
        mindMap: createBlankSubjectMindMap(),
      },
      {
        id: 'subj-ml',
        name: '機器學習理論',
        variantIndex: 6,
        position: ISLAND_SLOTS[3],
        createdAt: Date.now() - 86400000,
        updatedAt: Date.now() - 1800000,
        mindMap: createBlankSubjectMindMap(),
      },
      {
        id: 'subj-net',
        name: '計算機網路',
        variantIndex: 4,
        position: ISLAND_SLOTS[4],
        createdAt: Date.now() - 43200000,
        updatedAt: Date.now() - 900000,
        mindMap: createBlankSubjectMindMap(),
      },
    ],
  },
  {
    id: 'grp-lit-salon',
    code: 'INK2026',
    name: '唐宋詩詞夜讀社',
    isEmpty: false,
    sealText: '詩',
    createdAt: Date.now() - 86400000 * 10,
    members: DEFAULT_COLLABORATORS.slice(0, 2),
    subjects: [
      {
        id: 'subj-tang',
        name: '盛唐山水田園詩',
        variantIndex: 2,
        position: ISLAND_SLOTS[0],
        createdAt: Date.now() - 86400000 * 6,
        updatedAt: Date.now() - 5400000,
        mindMap: createBlankSubjectMindMap(),
      },
      {
        id: 'subj-song',
        name: '蘇辛豪放詞選',
        variantIndex: 5,
        position: ISLAND_SLOTS[1],
        createdAt: Date.now() - 86400000 * 5,
        updatedAt: Date.now() - 8400000,
        mindMap: createBlankSubjectMindMap(),
      },
      {
        id: 'subj-calligraphy',
        name: '楷書法帖鑑賞',
        variantIndex: 9,
        position: ISLAND_SLOTS[2],
        createdAt: Date.now() - 86400000 * 2,
        updatedAt: Date.now() - 3000000,
        mindMap: createBlankSubjectMindMap(),
      },
    ],
  },
  {
    id: 'grp-med-notes',
    code: 'MOXUE9',
    name: '生醫解剖共筆營',
    isEmpty: false,
    sealText: '醫',
    createdAt: Date.now() - 86400000 * 7,
    members: DEFAULT_COLLABORATORS,
    subjects: [
      {
        id: 'subj-neuro',
        name: '神經解剖學',
        variantIndex: 7,
        position: ISLAND_SLOTS[0],
        createdAt: Date.now() - 86400000 * 4,
        updatedAt: Date.now() - 1200000,
        mindMap: createBlankSubjectMindMap(),
      },
      {
        id: 'subj-biochem',
        name: '代謝生物化學',
        variantIndex: 11,
        position: ISLAND_SLOTS[1],
        createdAt: Date.now() - 86400000 * 3,
        updatedAt: Date.now() - 4200000,
        mindMap: createBlankSubjectMindMap(),
      },
    ],
  },
  {
    id: 'grp-empty-initial',
    code: '',
    name: '',
    isEmpty: true,
    sealText: '',
    createdAt: Date.now() - 86400000,
    members: [],
    subjects: [],
  },
];

// External joinable template groups (when a user enters a code not yet on their bamboo scroll)
export const JOINABLE_DIRECTORY_GROUPS: Record<string, StudyGroup> = {
  SHUYUAN: {
    id: 'grp-shuyuan-pub',
    code: 'SHUYUAN',
    name: '岳麓共讀書院',
    isEmpty: false,
    sealText: '書',
    createdAt: Date.now() - 86400000 * 2,
    members: DEFAULT_COLLABORATORS,
    subjects: [
      {
        id: 'subj-econ',
        name: '總體經濟學',
        variantIndex: 8,
        position: ISLAND_SLOTS[0],
        createdAt: Date.now() - 86400000,
        updatedAt: Date.now() - 1000000,
        mindMap: createBlankSubjectMindMap(),
      },
      {
        id: 'subj-law',
        name: '憲法與行政法',
        variantIndex: 10,
        position: ISLAND_SLOTS[1],
        createdAt: Date.now() - 86400000,
        updatedAt: Date.now() - 2000000,
        mindMap: createBlankSubjectMindMap(),
      },
    ],
  },
};

export const INITIAL_WORKSPACE_STATE: AppWorkspaceState = {
  groups: INITIAL_GROUPS,
  cloud: {
    connected: false,
    mode: 'backend',
    providerName: '青雲即時共編伺服器',
    accountEmail: '',
    user: null,
    serverUrl: '',
    supabaseUrl: '',
    supabaseAnonKey: '',
    geminiApiKey: '',
    aiApiKey: '',
    aiApiBaseUrl: '',
    aiModel: '',
    backendOnline: false,
    aiBackendConfigured: false,
    lastSyncedAt: Date.now(),
    syncStatus: 'offline',
    activeTabCount: 1,
    onlinePeerCount: 0,
    demoCollabEnabled: false,
    personalDrive: {
      provider: 'none',
      connected: false,
      accountLabel: '',
      userName: '',
      userEmail: '',
      userAvatar: '',
      tokenExpiresAt: null,
      folderName: '',
      folderId: '',
      googleClientId: '',
      lastSavedAt: null,
      archivedAssetCount: 0,
      autoArchiveAssets: true,
      hasSavedFolderHandle: false,
    },
  },
  darkMode: false,
  updatedAt: Date.now(),
};
