import type {
  AppWorkspaceState,
  CollaboratorPresence,
  RoomIconKey,
  StudyGroup,
  SubjectBlobColorKey,
  SubjectBlobSizeKey,
  SubjectIsland,
  SubjectMindMap,
} from '../types';

export const MAX_SUBJECT_ISLANDS = 30;

export interface SubjectBlobPaletteEntry {
  readonly key: SubjectBlobColorKey;
  readonly name: string;
  readonly base: string;
  readonly highlight: string;
  readonly text: string;
  readonly darkBase: string;
  readonly darkHighlight: string;
  readonly darkText: string;
}

/**
 * 16 harmonious Morandi soft-gradient blob colors calibrated for both
 * Warm Paper (#FAF7F2) light mode and Warm Charcoal (#171614) dark mode.
 */
export const SUBJECT_BLOB_PALETTE: Readonly<Record<SubjectBlobColorKey, SubjectBlobPaletteEntry>> = {
  sage: {
    key: 'sage',
    name: '鼠尾草綠',
    base: '#C5DFCE',
    highlight: '#D9ECDF',
    text: '#1E3A2B',
    darkBase: '#2F483B',
    darkHighlight: '#3E5E4E',
    darkText: '#E2F2E8',
  },
  blue: {
    key: 'blue',
    name: '霧灰藍',
    base: '#C2D7EC',
    highlight: '#D8E7F5',
    text: '#1B344E',
    darkBase: '#2D4157',
    darkHighlight: '#3C5672',
    darkText: '#E2EEF9',
  },
  terracotta: {
    key: 'terracotta',
    name: '淺陶土',
    base: '#ECC7BC',
    highlight: '#F5DCD4',
    text: '#4E2318',
    darkBase: '#57362D',
    darkHighlight: '#6E463B',
    darkText: '#FAE6E0',
  },
  caramel: {
    key: 'caramel',
    name: '淡焦糖',
    base: '#EED7AD',
    highlight: '#F6E6C8',
    text: '#4B3310',
    darkBase: '#544225',
    darkHighlight: '#6B5532',
    darkText: '#FBF0DA',
  },
  lavender: {
    key: 'lavender',
    name: '柔霧紫',
    base: '#D7C9E9',
    highlight: '#E7DEF3',
    text: '#34224C',
    darkBase: '#3F3453',
    darkHighlight: '#52446B',
    darkText: '#ECE5F7',
  },
  rose: {
    key: 'rose',
    name: '煙燻玫瑰',
    base: '#EBC6D2',
    highlight: '#F6DCE4',
    text: '#4D1E2E',
    darkBase: '#553240',
    darkHighlight: '#6C4252',
    darkText: '#F9E4EC',
  },
  apricot: {
    key: 'apricot',
    name: '暖杏桃',
    base: '#F2D2BA',
    highlight: '#F9E4D4',
    text: '#522D14',
    darkBase: '#583D28',
    darkHighlight: '#704F36',
    darkText: '#FBECE0',
  },
  butter: {
    key: 'butter',
    name: '奶油鵝黃',
    base: '#EFE5B2',
    highlight: '#F8F1CE',
    text: '#493D0E',
    darkBase: '#514A25',
    darkHighlight: '#675F32',
    darkText: '#FBF5DC',
  },
  matcha: {
    key: 'matcha',
    name: '嫩芽抹茶',
    base: '#D4E2B8',
    highlight: '#E5EED2',
    text: '#2E3E14',
    darkBase: '#3B4828',
    darkHighlight: '#4E5F36',
    darkText: '#EBF3DB',
  },
  mint: {
    key: 'mint',
    name: '薄荷湖綠',
    base: '#BEE0D8',
    highlight: '#D6EFE9',
    text: '#143B34',
    darkBase: '#274842',
    darkHighlight: '#355E57',
    darkText: '#DFF5F0',
  },
  mistCyan: {
    key: 'mistCyan',
    name: '冰霧青',
    base: '#BBDCE3',
    highlight: '#D4ECF1',
    text: '#153740',
    darkBase: '#28454D',
    darkHighlight: '#365B65',
    darkText: '#E0F2F6',
  },
  periwinkle: {
    key: 'periwinkle',
    name: '晴空藍紫',
    base: '#C5D0EC',
    highlight: '#DBE2F6',
    text: '#1E2B50',
    darkBase: '#313B59',
    darkHighlight: '#414F73',
    darkText: '#E4EAF9',
  },
  mauve: {
    key: 'mauve',
    name: '丁香藕紫',
    base: '#E2C9E0',
    highlight: '#EFE0EE',
    text: '#462243',
    darkBase: '#4B344A',
    darkHighlight: '#614460',
    darkText: '#F5E6F4',
  },
  coral: {
    key: 'coral',
    name: '珊瑚粉',
    base: '#F1C5C1',
    highlight: '#F8DCD9',
    text: '#531E1B',
    darkBase: '#593230',
    darkHighlight: '#704240',
    darkText: '#FCE5E3',
  },
  sand: {
    key: 'sand',
    name: '燕麥暖沙',
    base: '#E3D9C8',
    highlight: '#EFE8DC',
    text: '#3F3526',
    darkBase: '#494236',
    darkHighlight: '#5E5546',
    darkText: '#F3ECE0',
  },
  slate: {
    key: 'slate',
    name: '霧石暖灰',
    base: '#D2D5D9',
    highlight: '#E4E6E9',
    text: '#2B3036',
    darkBase: '#3A3D42',
    darkHighlight: '#4C5057',
    darkText: '#EAECEF',
  },
};

export const SUBJECT_BLOB_COLOR_ORDER: readonly SubjectBlobColorKey[] = [
  'sage',
  'blue',
  'terracotta',
  'caramel',
  'lavender',
  'rose',
  'apricot',
  'butter',
  'matcha',
  'mint',
  'mistCyan',
  'periwinkle',
  'mauve',
  'coral',
  'sand',
  'slate',
];

export const SUBJECT_BLOB_SIZES: Readonly<
  Record<SubjectBlobSizeKey, { readonly key: SubjectBlobSizeKey; readonly label: string; readonly diameter: number }>
> = {
  small: { key: 'small', label: '小', diameter: 132 },
  medium: { key: 'medium', label: '中', diameter: 164 },
  large: { key: 'large', label: '大', diameter: 196 },
};

export const GROUP_THEME_COLORS: readonly { readonly hex: string; readonly name: string }[] = [
  { hex: '#5E8E78', name: '鼠尾草綠' },
  { hex: '#5C81A8', name: '霧灰藍' },
  { hex: '#C67B5D', name: '淺陶土' },
  { hex: '#7C72A8', name: '柔霧紫' },
  { hex: '#D6A848', name: '淡焦糖' },
];

export const ROOM_ICON_KEYS: readonly { readonly key: RoomIconKey; readonly label: string }[] = [
  { key: 'nodes', label: '節點' },
  { key: 'book', label: '書本' },
  { key: 'layers', label: '層級' },
  { key: 'diamond', label: '菱形' },
  { key: 'orbit', label: '軌道' },
  { key: 'grid', label: '矩陣' },
];

export function resolveSubjectBlobColorKey(
  subject: Pick<SubjectIsland, 'blobColor' | 'variantIndex'>,
): SubjectBlobColorKey {
  if (subject.blobColor && subject.blobColor in SUBJECT_BLOB_PALETTE) {
    return subject.blobColor;
  }
  const idx = Math.abs(Math.floor(subject.variantIndex || 0)) % SUBJECT_BLOB_COLOR_ORDER.length;
  return SUBJECT_BLOB_COLOR_ORDER[idx] ?? 'sage';
}

export function resolveSubjectBlobSizeKey(
  subject: Pick<SubjectIsland, 'blobSize' | 'scale'>,
): SubjectBlobSizeKey {
  if (subject.blobSize && subject.blobSize in SUBJECT_BLOB_SIZES) {
    return subject.blobSize;
  }
  if (typeof subject.scale === 'number') {
    if (subject.scale >= 1.18) return 'large';
    if (subject.scale <= 0.85) return 'small';
  }
  return 'medium';
}

export const APP_COPY = {
  brandName: 'Nodes',
  brandSubtitle: '心智圖共編筆記',
  defaultRootNodeText: '請輸入文本',
  defaultChildNodeText: '新分支節點',
  defaultRelationLabel: '點擊添加關聯說明',
  cloudModal: {
    title: '帳號與雲端設定',
    subtitle: '串聯 Google 雲端備份、Supabase 即時共編與 AI 智慧生成',
    connectBtn: '連結雲端',
    disconnectBtn: '中斷連線',
    syncNowBtn: '立即同步',
    connectedBadge: '已同步',
    disconnectedBadge: '本機暫存',
    exportBackupBtn: '匯出備份 JSON',
    demoCollabLabel: '開啟共編演示',
    tabSyncHint: '同瀏覽器多分頁編輯皆會即時同步。',
  },
  groupModal: {
    createTab: '建立新群組',
    joinTab: '加入房間',
    groupNameLabel: '群組名稱',
    groupNamePlaceholder: '例如：Q4 品牌重塑討論',
    sealLabel: '幾何主題色',
    createSubmit: '建立並加入',
    joinCodeLabel: '輸入房間碼',
    joinCodePlaceholder: '例如：NDS-8421',
    joinSubmit: '進入房間',
    availableCodesHint: '可試用示範房間碼：LAW-2026、NDS-8421、DEV-1904',
    codeNotFoundError: '找不到對應的房間碼，請確認後再試（或直接建立新群組）。',
  },
  islandScene: {
    backToScroll: '返回',
    copyCode: '複製房間碼',
    copiedCode: '已複製',
    addSubjectTooltip: '添加科目',
    maxReachedNotice: '單一群組最多可建立 30 個科目，請先整理既有科目。',
    createSubjectTitle: '添加科目',
    subjectNameLabel: '科目名稱',
    subjectNamePlaceholder: '例如：憲法、系統架構、閱讀筆記',
    islandStyleLabel: '柔和配色',
    autoStyleLabel: '自動配色',
    createSubjectSubmit: '建立科目',
    emptyIslandsPrompt: '點擊右下角「添加科目」，建立這個房間的第一個心智圖白板',
    nodesUnit: '個節點',
    islandsCountLabel: '個科目',
  },
  mindMapScene: {
    backToIslands: '返回科目',
    tools: {
      select: '選取拖曳',
      brush: '畫筆註記',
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
    connectHintSource: '關聯模式：請點選起點節點或圖片畫框',
    connectHintTarget: '已選定起點，請點選目標節點或圖片完成關聯線',
    imageModal: {
      title: '增添圖像至白板',
      uploadLabel: '從本機上傳圖片（PNG / JPG / WebP）',
      galleryTitle: '或貼上圖片網址',
      captionLabel: '圖片標題（選填）',
      captionPlaceholder: '例如：系統架構流程示意圖',
      insertBtn: '加入畫布',
    },
    pdfImportModal: {
      title: '匯入 PDF · AI 智慧生成心智圖',
      subtitle: '上傳講義或文件 PDF，自動萃取章節脈絡、關鍵節點與跨分支關聯線',
      uploadCta: '選擇 PDF 檔案',
      orTrySample: '或直接試用內建範例文件',
      generatingLabel: '正在解析內容、梳理結構並生成節點⋯',
      applyBtn: '套用至目前白板',
    },
    exportSuccessToast: '已匯出高解析心智圖 PDF',
  },
} as const;

export interface InkColorOption {
  readonly id: string;
  readonly name: string;
  readonly hex: string;
  readonly swatchClass: string;
}

export const INK_TEXT_COLORS: readonly InkColorOption[] = [
  { id: 'ink', name: '深炭黑', hex: '#221F1D', swatchClass: 'bg-ink' },
  { id: 'sage', name: '鼠尾草綠', hex: '#5E8E78', swatchClass: 'bg-sageStroke' },
  { id: 'blue', name: '霧灰藍', hex: '#5C81A8', swatchClass: 'bg-blueStroke' },
  { id: 'clay', name: '淺陶土', hex: '#C67B5D', swatchClass: 'bg-clayStroke' },
  { id: 'lavender', name: '柔霧紫', hex: '#7C72A8', swatchClass: 'bg-lavStroke' },
  { id: 'gold', name: '暖琥珀', hex: '#9E731F', swatchClass: 'bg-rootStroke' },
  { id: 'danger', name: '磚紅強調', hex: '#B44C3B', swatchClass: 'bg-danger' },
];

export const HIGHLIGHTER_COLORS: readonly InkColorOption[] = [
  { id: 'canary', name: '鵝黃螢光', hex: 'rgba(247, 227, 140, 0.52)', swatchClass: 'bg-highlight-canary' },
  { id: 'celadon', name: '鼠尾草螢光', hex: 'rgba(197, 223, 206, 0.55)', swatchClass: 'bg-highlight-celadon' },
  { id: 'peach', name: '暖陶螢光', hex: 'rgba(242, 201, 190, 0.55)', swatchClass: 'bg-highlight-peach' },
  { id: 'sky', name: '霧藍螢光', hex: 'rgba(194, 215, 236, 0.55)', swatchClass: 'bg-highlight-sky' },
];

export interface NodeCardColorOption {
  readonly id: string;
  readonly name: string;
  readonly hex: string;
}

export const NODE_CARD_COLORS: readonly NodeCardColorOption[] = [
  { id: 'default', name: '預設', hex: '' },
  { id: 'gold', name: '暖琥珀', hex: '#FCF0CE' },
  { id: 'sage', name: '鼠尾草綠', hex: '#E6F2EC' },
  { id: 'blue', name: '霧灰藍', hex: '#E7EEF6' },
  { id: 'clay', name: '淺陶土', hex: '#F9EBE5' },
  { id: 'lavender', name: '柔霧紫', hex: '#ECE9F6' },
  { id: 'rose', name: '煙燻玫瑰', hex: '#F8E5EA' },
  { id: 'mint', name: '薄荷湖綠', hex: '#DFF1EC' },
  { id: 'sand', name: '燕麥暖沙', hex: '#EFE7DA' },
  { id: 'charcoal', name: '深炭墨', hex: '#2E2A27' },
];

export const FONT_SIZE_OPTIONS: readonly number[] = [14, 16, 18, 22, 26, 32, 36];

export const BRUSH_SIZE_OPTIONS: readonly { readonly label: string; readonly size: number }[] = [
  { label: '細筆', size: 2.5 },
  { label: '標準', size: 4.5 },
  { label: '粗筆', size: 8 },
];

export interface IslandVariantMeta {
  readonly index: number;
  readonly poemName: string;
  readonly motif: string;
}

export const ISLAND_VARIANTS: readonly IslandVariantMeta[] = SUBJECT_BLOB_COLOR_ORDER.map(
  (key, index) => ({
    index,
    poemName: SUBJECT_BLOB_PALETTE[key].name,
    motif: SUBJECT_BLOB_PALETTE[key].base,
  }),
);

// Curated harmonious organic positions for up to 30 subject blobs (% coordinates)
export const ISLAND_SLOTS: readonly { readonly x: number; readonly y: number }[] = [
  { x: 30, y: 35 },
  { x: 52, y: 30 },
  { x: 70, y: 44 },
  { x: 37, y: 66 },
  { x: 60, y: 69 },
  { x: 18, y: 54 },
  { x: 82, y: 62 },
  { x: 22, y: 24 },
  { x: 74, y: 24 },
  { x: 50, y: 50 },
  { x: 18, y: 76 },
  { x: 80, y: 78 },
  { x: 40, y: 22 },
  { x: 63, y: 22 },
  { x: 48, y: 78 },
  { x: 86, y: 36 },
];

export interface GalleryArtwork {
  readonly id: string;
  readonly title: string;
  readonly src: string;
  readonly caption: string;
}

export const GALLERY_ARTWORKS: readonly GalleryArtwork[] = [];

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
    filename: '系統架構與演算法_核心整理.pdf',
    title: '系統架構與演算法脈絡',
    pages: 18,
    rawText: `系統架構與演算法脈絡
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
    name: '林小明（我）',
    sealChar: '林',
    accentToken: 'pine-jade',
    lastSeen: Date.now(),
  },
  {
    id: 'peer-chen',
    name: '陳冠宇',
    sealChar: '陳',
    accentToken: 'cinnabar',
    lastSeen: Date.now() - 4000,
  },
  {
    id: 'peer-sarah',
    name: 'Sarah',
    sealChar: 'S',
    accentToken: 'mineral-cyan',
    lastSeen: Date.now() - 12000,
  },
];

export function createBlankSubjectMindMap(
  rootText: string = APP_COPY.defaultRootNodeText,
): SubjectMindMap {
  return {
    nodes: [
      {
        id: `root-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: rootText,
        x: 0,
        y: 0,
        parentId: null,
        direction: null,
        fontSize: 22,
        textColor: '#221F1D',
        isRoot: true,
      },
    ],
    relations: [],
    images: [],
    strokes: [],
  };
}

function createSampleLawMindMap(): SubjectMindMap {
  return {
    nodes: [
      {
        id: 'n-root-law',
        text: '民法總則核心體系',
        x: 0,
        y: 0,
        parentId: null,
        direction: null,
        fontSize: 24,
        textColor: '#221F1D',
        isRoot: true,
      },
      {
        id: 'n-law-1',
        text: '權利主體與行為能力',
        x: -310,
        y: -110,
        parentId: 'n-root-law',
        direction: 'left',
        fontSize: 17,
        textColor: '#5E8E78',
      },
      {
        id: 'n-law-2',
        text: '法律行為與意思表示',
        x: -310,
        y: 110,
        parentId: 'n-root-law',
        direction: 'left',
        fontSize: 17,
        textColor: '#5C81A8',
      },
      {
        id: 'n-law-3',
        text: '代理權限與無權處分',
        x: 310,
        y: -110,
        parentId: 'n-root-law',
        direction: 'right',
        fontSize: 17,
        textColor: '#C67B5D',
      },
      {
        id: 'n-law-4',
        text: '消滅時效與除斥期間',
        x: 310,
        y: 110,
        parentId: 'n-root-law',
        direction: 'right',
        fontSize: 17,
        textColor: '#7C72A8',
      },
      {
        id: 'n-law-5',
        text: '表見代理要件整理',
        x: 0,
        y: -210,
        parentId: 'n-root-law',
        direction: 'top',
        fontSize: 16,
        textColor: '#221F1D',
      },
      {
        id: 'n-law-6',
        text: '近期實務決議與爭點',
        x: 0,
        y: 210,
        parentId: 'n-root-law',
        direction: 'bottom',
        fontSize: 16,
        textColor: '#9E731F',
      },
    ],
    relations: [
      {
        id: 'rel-law-1',
        sourceId: 'n-law-3',
        targetId: 'n-law-4',
        label: '撤銷與承認之除斥期間對照',
        curveOffset: 54,
        color: '#C67B5D',
      },
      {
        id: 'rel-law-2',
        sourceId: 'n-law-1',
        targetId: 'n-law-5',
        label: '限制行為能力人代理效力',
        curveOffset: -46,
        color: '#5C81A8',
      },
    ],
    images: [],
    strokes: [],
  };
}

function createSampleProductMindMap(): SubjectMindMap {
  return {
    nodes: [
      {
        id: 'n-root-prod',
        text: '2026 年度產品策略',
        x: 0,
        y: 0,
        parentId: null,
        direction: null,
        fontSize: 24,
        textColor: '#221F1D',
        isRoot: true,
      },
      {
        id: 'n-prod-1',
        text: '用戶研究與訪談洞察',
        x: -310,
        y: -105,
        parentId: 'n-root-prod',
        direction: 'left',
        fontSize: 17,
        textColor: '#5E8E78',
      },
      {
        id: 'n-prod-2',
        text: '設計與互動原型',
        x: -310,
        y: 105,
        parentId: 'n-root-prod',
        direction: 'left',
        fontSize: 17,
        textColor: '#5C81A8',
      },
      {
        id: 'n-prod-3',
        text: '多人即時共編畫布',
        x: 310,
        y: -105,
        parentId: 'n-root-prod',
        direction: 'right',
        fontSize: 17,
        textColor: '#C67B5D',
      },
      {
        id: 'n-prod-4',
        text: '雲端同步與技術架構',
        x: 310,
        y: 105,
        parentId: 'n-root-prod',
        direction: 'right',
        fontSize: 17,
        textColor: '#7C72A8',
      },
    ],
    relations: [
      {
        id: 'rel-prod-1',
        sourceId: 'n-prod-2',
        targetId: 'n-prod-4',
        label: '即時游標與低延遲同步規格',
        curveOffset: 52,
        color: '#7C72A8',
      },
    ],
    images: [],
    strokes: [],
  };
}

export const INITIAL_GROUPS: readonly StudyGroup[] = [
  {
    id: 'grp-law-club',
    code: 'LAW-2026',
    name: '法研讀書會',
    isEmpty: false,
    sealText: '法',
    themeColor: '#5E8E78',
    iconKey: 'nodes',
    createdAt: Date.now() - 86400000 * 3,
    members: DEFAULT_COLLABORATORS,
    subjects: [
      {
        id: 'subj-civil-law',
        name: '民法總則',
        variantIndex: 0,
        blobColor: 'sage',
        blobSize: 'large',
        position: { x: 30, y: 35 },
        createdAt: Date.now() - 86400000 * 3,
        updatedAt: Date.now() - 600000,
        mindMap: createSampleLawMindMap(),
      },
      {
        id: 'subj-criminal-law',
        name: '刑法分則',
        variantIndex: 1,
        blobColor: 'blue',
        blobSize: 'medium',
        position: { x: 52, y: 30 },
        createdAt: Date.now() - 86400000 * 2,
        updatedAt: Date.now() - 1800000,
        mindMap: createBlankSubjectMindMap('刑法分則體系'),
      },
      {
        id: 'subj-admin-law',
        name: '行政法救濟',
        variantIndex: 2,
        blobColor: 'terracotta',
        blobSize: 'large',
        position: { x: 70, y: 44 },
        createdAt: Date.now() - 86400000 * 2,
        updatedAt: Date.now() - 3600000,
        mindMap: createBlankSubjectMindMap('行政爭訟與救濟'),
      },
      {
        id: 'subj-infosec',
        name: '資訊安全',
        variantIndex: 3,
        blobColor: 'caramel',
        blobSize: 'medium',
        position: { x: 37, y: 66 },
        createdAt: Date.now() - 86400000,
        updatedAt: Date.now() - 5200000,
        mindMap: createBlankSubjectMindMap('資訊安全與密碼學'),
      },
      {
        id: 'subj-securities',
        name: '證券交易法',
        variantIndex: 4,
        blobColor: 'lavender',
        blobSize: 'small',
        position: { x: 60, y: 69 },
        createdAt: Date.now() - 86400000,
        updatedAt: Date.now() - 7200000,
        mindMap: createBlankSubjectMindMap('證券交易法要點'),
      },
    ],
  },
  {
    id: 'grp-product-2026',
    code: 'NDS-8421',
    name: '2026 年度產品策略',
    isEmpty: false,
    sealText: '策',
    themeColor: '#5C81A8',
    iconKey: 'layers',
    createdAt: Date.now() - 86400000 * 5,
    members: DEFAULT_COLLABORATORS,
    subjects: [
      {
        id: 'subj-roadmap',
        name: '年度產品路線圖',
        variantIndex: 5,
        blobColor: 'rose',
        blobSize: 'large',
        position: { x: 34, y: 42 },
        createdAt: Date.now() - 86400000 * 4,
        updatedAt: Date.now() - 900000,
        mindMap: createSampleProductMindMap(),
      },
      {
        id: 'subj-research',
        name: '用戶訪談洞察',
        variantIndex: 9,
        blobColor: 'mint',
        blobSize: 'medium',
        position: { x: 62, y: 38 },
        createdAt: Date.now() - 86400000 * 3,
        updatedAt: Date.now() - 2100000,
        mindMap: createBlankSubjectMindMap('用戶研究與訪談洞察'),
      },
      {
        id: 'subj-design-sys',
        name: '介面原型規範',
        variantIndex: 11,
        blobColor: 'periwinkle',
        blobSize: 'medium',
        position: { x: 50, y: 66 },
        createdAt: Date.now() - 86400000 * 2,
        updatedAt: Date.now() - 3400000,
        mindMap: createBlankSubjectMindMap('設計系統與互動規範'),
      },
    ],
  },
  {
    id: 'grp-dev-arch',
    code: 'DEV-1904',
    name: '系統模組與演算法',
    isEmpty: false,
    sealText: '研',
    themeColor: '#7C72A8',
    iconKey: 'grid',
    createdAt: Date.now() - 86400000 * 7,
    members: DEFAULT_COLLABORATORS,
    subjects: [
      {
        id: 'subj-algo-core',
        name: '資料結構與演算法',
        variantIndex: 10,
        blobColor: 'mistCyan',
        blobSize: 'large',
        position: { x: 36, y: 46 },
        createdAt: Date.now() - 86400000 * 5,
        updatedAt: Date.now() - 1200000,
        mindMap: createBlankSubjectMindMap('資料結構與演算法'),
      },
      {
        id: 'subj-distributed',
        name: '分散式資料庫',
        variantIndex: 6,
        blobColor: 'apricot',
        blobSize: 'medium',
        position: { x: 64, y: 52 },
        createdAt: Date.now() - 86400000 * 3,
        updatedAt: Date.now() - 4200000,
        mindMap: createBlankSubjectMindMap('分散式系統與一致性'),
      },
    ],
  },
];

// Public template rooms that users can test-join by room code when offline
export const JOINABLE_DIRECTORY_GROUPS: Record<string, StudyGroup> = {
  'MAP-3019': {
    id: 'grp-dir-map3019',
    code: 'MAP-3019',
    name: '讀書架構整理筆記',
    isEmpty: false,
    sealText: '讀',
    themeColor: '#5C81A8',
    iconKey: 'book',
    createdAt: Date.now() - 86400000 * 2,
    members: DEFAULT_COLLABORATORS,
    subjects: [
      {
        id: 'subj-reading-1',
        name: '認知心理學',
        variantIndex: 8,
        blobColor: 'matcha',
        blobSize: 'medium',
        position: { x: 38, y: 44 },
        createdAt: Date.now() - 86400000,
        updatedAt: Date.now() - 1000000,
        mindMap: createBlankSubjectMindMap('認知心理學筆記'),
      },
      {
        id: 'subj-reading-2',
        name: '經濟學原理',
        variantIndex: 7,
        blobColor: 'butter',
        blobSize: 'medium',
        position: { x: 64, y: 52 },
        createdAt: Date.now() - 86400000,
        updatedAt: Date.now() - 2000000,
        mindMap: createBlankSubjectMindMap('總體與個體經濟'),
      },
    ],
  },
  'UXB-5572': {
    id: 'grp-dir-uxb5572',
    code: 'UXB-5572',
    name: '介面原型腦力激盪',
    isEmpty: false,
    sealText: '設',
    themeColor: '#C67B5D',
    iconKey: 'diamond',
    createdAt: Date.now() - 86400000 * 2,
    members: DEFAULT_COLLABORATORS,
    subjects: [
      {
        id: 'subj-ux-1',
        name: '互動流程設計',
        variantIndex: 13,
        blobColor: 'coral',
        blobSize: 'large',
        position: { x: 48, y: 46 },
        createdAt: Date.now() - 86400000,
        updatedAt: Date.now() - 1500000,
        mindMap: createBlankSubjectMindMap('互動流程與微動效'),
      },
    ],
  },
};

export const INITIAL_WORKSPACE_STATE: AppWorkspaceState = {
  groups: INITIAL_GROUPS,
  cloud: {
    connected: false,
    mode: 'backend',
    providerName: 'Nodes 雲端同步',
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
