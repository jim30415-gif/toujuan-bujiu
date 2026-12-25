import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Cloud,
  ExternalLink,
  Keyboard,
  LayoutGrid,
  Sparkles,
  Users,
  X,
} from 'lucide-react';

export type GuideTabKey = 'cloud' | 'collab' | 'ai' | 'basics';

export interface UserGuideModalProps {
  readonly isOpen: boolean;
  readonly initialTab?: GuideTabKey;
  readonly onClose: () => void;
}

interface GuideTabMeta {
  readonly key: GuideTabKey;
  readonly label: string;
  readonly shortLabel: string;
  readonly subtitle: string;
  readonly icon: React.ReactNode;
}

const GUIDE_TABS: readonly GuideTabMeta[] = [
  {
    key: 'cloud',
    label: '登入雲端備份',
    shortLabel: '登入雲端',
    subtitle: '綁定 Google 雲端硬碟或本機資料夾，個人筆記隨時安全備份與跨裝置還原',
    icon: <Cloud className="w-4 h-4" />,
  },
  {
    key: 'collab',
    label: '多人即時共編',
    shortLabel: '即時共編',
    subtitle: '透過免費 Supabase 專案建立即時房間，同步游標、文字輸入、節點拖曳與筆跡',
    icon: <Users className="w-4 h-4" />,
  },
  {
    key: 'ai',
    label: 'AI API 導入 PDF',
    shortLabel: 'AI 導入',
    subtitle: '接入 Gemini、OpenAI 或 OpenRouter API，上傳 PDF 講義一鍵生成結構化心智圖',
    icon: <Sparkles className="w-4 h-4" />,
  },
  {
    key: 'basics',
    label: '基本功能介紹',
    shortLabel: '基本功能',
    subtitle: '大廳、16 色科目空間、白板分支連動、畫筆註記、快捷鍵與平板操作總覽',
    icon: <LayoutGrid className="w-4 h-4" />,
  },
];

/* -------------------------------------------------------------------------- */
/* Custom Vector UI Illustrations (Retina-sharp, offline-safe, dark-friendly) */
/* -------------------------------------------------------------------------- */

const CloudGuideIllustration: React.FC = () => (
  <svg
    viewBox="0 0 760 250"
    className="w-full h-auto rounded-xl border border-line dark:border-night-line bg-paper dark:bg-night-ink"
    role="img"
    aria-label="登入雲端備份流程圖解：點擊右上角登入按鈕、授權 Google 雲端硬碟、建立 Nodes 專屬備份資料夾"
  >
    <defs>
      <pattern id="guide-dots-cloud" width="18" height="18" patternUnits="userSpaceOnUse">
        <circle cx="1.5" cy="1.5" r="1" fill="#C9C0B4" opacity="0.45" />
      </pattern>
      <marker id="guide-arrow-cloud" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M 1 1 L 9 5 L 1 9 z" fill="#5E8E78" />
      </marker>
    </defs>

    <rect width="760" height="250" fill="url(#guide-dots-cloud)" />

    {/* Step 1: Homepage Header Login Button */}
    <g transform="translate(22, 24)">
      <rect x="0" y="0" width="210" height="202" rx="14" fill="#FFFDF9" stroke="#D8D0C4" strokeWidth="1.5" />
      <rect x="12" y="12" width="54" height="20" rx="10" fill="#E6F2EC" />
      <text x="39" y="26" textAnchor="middle" fontSize="11" fontWeight="700" fill="#3B6B56">步驟 1</text>
      <text x="74" y="26" fontSize="12" fontWeight="700" fill="#221F1D">點擊右上角「登入」</text>

      {/* Mock Browser Top Bar */}
      <rect x="14" y="44" width="182" height="44" rx="10" fill="#FAF7F2" stroke="#DFD8CE" strokeWidth="1.2" />
      <rect x="24" y="56" width="20" height="20" rx="5" fill="#221F1D" />
      <circle cx="34" cy="66" r="3.5" fill="#FFFDF9" />
      <text x="50" y="70" fontSize="11.5" fontWeight="700" fill="#221F1D">Nodes</text>

      {/* Highlighted Login Button */}
      <rect x="128" y="53" width="60" height="26" rx="13" fill="#FCF0CE" stroke="#D6A848" strokeWidth="2" />
      <text x="158" y="70" textAnchor="middle" fontSize="11" fontWeight="700" fill="#8D691E">登入</text>
      {/* Pointer highlight ring */}
      <circle cx="158" cy="66" r="24" fill="none" stroke="#D6A848" strokeWidth="1.5" strokeDasharray="4 3" />

      {/* Caption box */}
      <rect x="14" y="106" width="182" height="80" rx="10" fill="#FAF7F2" stroke="#DFD8CE" strokeWidth="1" />
      <text x="24" y="128" fontSize="11" fontWeight="700" fill="#221F1D">首頁 / 科目 / 白板皆可開啟</text>
      <text x="24" y="147" fontSize="10.5" fill="#6F675F">點擊右上角「登入」按鈕，</text>
      <text x="24" y="164" fontSize="10.5" fill="#6F675F">切換到「Google 雲端」分頁。</text>
    </g>

    {/* Connector 1 -> 2 */}
    <path d="M236 125 L268 125" stroke="#5E8E78" strokeWidth="2.2" markerEnd="url(#guide-arrow-cloud)" />

    {/* Step 2: Cloud Modal Tabs & Connect Button */}
    <g transform="translate(274, 24)">
      <rect x="0" y="0" width="218" height="202" rx="14" fill="#FFFDF9" stroke="#D8D0C4" strokeWidth="1.5" />
      <rect x="12" y="12" width="54" height="20" rx="10" fill="#E7EEF6" />
      <text x="39" y="26" textAnchor="middle" fontSize="11" fontWeight="700" fill="#3D5E82">步驟 2</text>
      <text x="74" y="26" fontSize="12" fontWeight="700" fill="#221F1D">綁定個人儲存空間</text>

      {/* Mini Modal Tabs */}
      <rect x="14" y="42" width="190" height="26" rx="8" fill="#FAF7F2" stroke="#DFD8CE" />
      <rect x="17" y="45" width="66" height="20" rx="6" fill="#221F1D" />
      <text x="50" y="59" textAnchor="middle" fontSize="10" fontWeight="700" fill="#FFFDF9">Google 雲端</text>
      <text x="114" y="59" textAnchor="middle" fontSize="10" fill="#6F675F">共編</text>
      <text x="168" y="59" textAnchor="middle" fontSize="10" fill="#6F675F">AI API</text>

      {/* Google OAuth Button */}
      <rect x="14" y="78" width="190" height="36" rx="9" fill="#E7EEF6" stroke="#5C81A8" strokeWidth="1.5" />
      <circle cx="34" cy="96" r="9" fill="#FFFDF9" stroke="#5C81A8" strokeWidth="1.2" />
      <text x="34" y="100" textAnchor="middle" fontSize="11" fontWeight="800" fill="#5C81A8">G</text>
      <text x="52" y="100" fontSize="11.5" fontWeight="700" fill="#221F1D">連結 Google 雲端硬碟</text>

      {/* Local Folder Option */}
      <rect x="14" y="122" width="190" height="32" rx="9" fill="#FAF7F2" stroke="#D8D0C4" strokeWidth="1.2" strokeDasharray="4 2" />
      <text x="109" y="142" textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#6F675F">或選擇「本機資料夾」離線備份</text>

      <text x="16" y="176" fontSize="10" fill="#6F675F">✓ 僅存取本軟體建立的備份檔</text>
      <text x="16" y="191" fontSize="10" fill="#6F675F">✓ 不影響你原本的 Drive 檔案</text>
    </g>

    {/* Connector 2 -> 3 */}
    <path d="M496 125 L528 125" stroke="#5E8E78" strokeWidth="2.2" markerEnd="url(#guide-arrow-cloud)" />

    {/* Step 3: Auto Backup & Restore */}
    <g transform="translate(534, 24)">
      <rect x="0" y="0" width="204" height="202" rx="14" fill="#FFFDF9" stroke="#D8D0C4" strokeWidth="1.5" />
      <rect x="12" y="12" width="54" height="20" rx="10" fill="#E6F2EC" />
      <text x="39" y="26" textAnchor="middle" fontSize="11" fontWeight="700" fill="#3B6B56">步驟 3</text>
      <text x="74" y="26" fontSize="12" fontWeight="700" fill="#221F1D">隨時備份與還原</text>

      {/* Folder Card */}
      <rect x="14" y="44" width="176" height="68" rx="10" fill="#E6F2EC" stroke="#5E8E78" strokeWidth="1.4" />
      <path d="M26 60h16l4 4h22v22H26z" fill="#5E8E78" opacity="0.25" stroke="#5E8E78" strokeWidth="1.5" />
      <text x="78" y="70" fontSize="11.5" fontWeight="700" fill="#221F1D">My Drive / Nodes</text>
      <text x="78" y="86" fontSize="9.5" fill="#3B6B56">nodes-backup.json</text>
      <circle cx="172" cy="59" r="5" fill="#5E8E78" />
      <text x="78" y="101" fontSize="9.5" fill="#3B6B56">已連線・自動同步</text>

      {/* Two Action Buttons */}
      <rect x="14" y="122" width="84" height="30" rx="8" fill="#221F1D" />
      <text x="56" y="141" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#FFFDF9">立即備份</text>

      <rect x="106" y="122" width="84" height="30" rx="8" fill="#FAF7F2" stroke="#D8D0C4" strokeWidth="1.2" />
      <text x="148" y="141" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#221F1D">重新載入</text>

      <text x="16" y="174" fontSize="10" fill="#6F675F">換手機、iPad 或電腦登入同帳號，</text>
      <text x="16" y="189" fontSize="10" fill="#6F675F">點「重新載入」即可拉回所有筆記。</text>
    </g>
  </svg>
);

const CollabGuideIllustration: React.FC = () => (
  <svg
    viewBox="0 0 760 270"
    className="w-full h-auto rounded-xl border border-line dark:border-night-line bg-paper dark:bg-night-ink"
    role="img"
    aria-label="多人即時共編架構圖解：左側為 Supabase 專案與 SQL 建表流程，右側為同房間即時游標、編輯狀態與在線名單"
  >
    <defs>
      <pattern id="guide-dots-collab" width="18" height="18" patternUnits="userSpaceOnUse">
        <circle cx="1.5" cy="1.5" r="1" fill="#C9C0B4" opacity="0.45" />
      </pattern>
      <marker id="guide-arrow-collab" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M 1 1 L 9 5 L 1 9 z" fill="#5C81A8" />
      </marker>
    </defs>

    <rect width="760" height="270" fill="url(#guide-dots-collab)" />

    {/* Left Panel: Supabase Setup */}
    <g transform="translate(20, 20)">
      <rect x="0" y="0" width="290" height="230" rx="14" fill="#FFFDF9" stroke="#D8D0C4" strokeWidth="1.5" />
      <rect x="14" y="14" width="114" height="22" rx="11" fill="#E6F2EC" />
      <text x="71" y="29" textAnchor="middle" fontSize="11" fontWeight="700" fill="#2E6B50">A. Supabase 設定</text>
      <text x="136" y="29" fontSize="10.5" fill="#6F675F">只需設定一次</text>

      {/* URL & Key Inputs */}
      <text x="16" y="56" fontSize="10" fontWeight="700" fill="#6F675F">1. 貼上 Project URL 與 Anon Key</text>
      <rect x="16" y="62" width="258" height="24" rx="6" fill="#FAF7F2" stroke="#DFD8CE" />
      <text x="24" y="78" fontSize="10" fontFamily="monospace" fill="#221F1D">https://xxxx.supabase.co</text>
      <rect x="16" y="92" width="258" height="24" rx="6" fill="#FAF7F2" stroke="#DFD8CE" />
      <text x="24" y="108" fontSize="10" fontFamily="monospace" fill="#6F675F">eyJhbGciOiJIUzI1NiIsInR5cCI...</text>

      {/* SQL Box */}
      <text x="16" y="136" fontSize="10" fontWeight="700" fill="#6F675F">2. 複製內建 SQL 到 SQL Editor 執行</text>
      <rect x="16" y="142" width="258" height="36" rx="8" fill="#211F1C" />
      <text x="26" y="158" fontSize="9.5" fontFamily="monospace" fill="#C5DFCE">create table if not exists rooms ...</text>
      <text x="26" y="171" fontSize="9.5" fontFamily="monospace" fill="#F7E38C">alter publication supabase_realtime ...</text>

      {/* Login & Upload to Collab */}
      <rect x="16" y="188" width="124" height="28" rx="8" fill="#E7EEF6" stroke="#5C81A8" strokeWidth="1.2" />
      <text x="78" y="206" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#3D5E82">3. Google / Email 登入</text>
      <rect x="148" y="188" width="126" height="28" rx="8" fill="#FCF0CE" stroke="#D6A848" strokeWidth="1.2" />
      <text x="211" y="206" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#8D691E">4. 一鍵上傳現有筆記</text>
    </g>

    {/* Realtime Sync Bridge Arrow */}
    <g>
      <path d="M314 135 L354 135" stroke="#5C81A8" strokeWidth="2.4" markerEnd="url(#guide-arrow-collab)" />
      <rect x="313" y="102" width="44" height="22" rx="11" fill="#E7EEF6" stroke="#5C81A8" strokeWidth="1" />
      <text x="335" y="117" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#3D5E82">即時</text>
    </g>

    {/* Right Panel: Live Multiplayer Whiteboard */}
    <g transform="translate(362, 20)">
      <rect x="0" y="0" width="378" height="230" rx="14" fill="#FFFDF9" stroke="#D8D0C4" strokeWidth="1.5" />

      {/* Top Whiteboard Header */}
      <rect x="12" y="12" width="354" height="34" rx="10" fill="#FAF7F2" stroke="#DFD8CE" />
      <rect x="20" y="19" width="84" height="20" rx="6" fill="#221F1D" />
      <text x="62" y="33" textAnchor="middle" fontSize="10" fontFamily="monospace" fontWeight="700" fill="#FFFDF9">#LAW-2026</text>
      <text x="112" y="33" fontSize="10.5" fontWeight="600" fill="#6F675F">分享房間碼給同學加入</text>

      {/* Clickable Online Status Pill */}
      <rect x="256" y="17" width="104" height="24" rx="12" fill="#E6F2EC" stroke="#5E8E78" strokeWidth="1.5" />
      <circle cx="268" cy="29" r="3.5" fill="#5E8E78" />
      <text x="277" y="33" fontSize="10" fontWeight="700" fill="#2E6B50">3 人在線 ▾</text>

      {/* Popover preview under Online Pill */}
      <rect x="234" y="48" width="132" height="72" rx="10" fill="#FFFDF9" stroke="#5E8E78" strokeWidth="1.3" />
      <circle cx="248" cy="64" r="6" fill="#5E8E78" />
      <text x="259" y="68" fontSize="9.5" fontWeight="600" fill="#221F1D">林同學 (編輯中)</text>
      <circle cx="248" cy="82" r="6" fill="#C67B5D" />
      <text x="259" y="86" fontSize="9.5" fontWeight="600" fill="#221F1D">陳同學 (檢視中)</text>
      <rect x="244" y="95" width="112" height="18" rx="5" fill="#221F1D" />
      <text x="300" y="107" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#FFFDF9">↻ 立即同步</text>

      {/* Mind Map Nodes + Live Cursors */}
      <path d="M110 132 C 136 132, 136 98, 162 98" fill="none" stroke="#8B8176" strokeWidth="1.8" />
      <path d="M110 132 C 136 132, 136 168, 162 168" fill="none" stroke="#8B8176" strokeWidth="1.8" />

      {/* Root Node */}
      <rect x="22" y="114" width="88" height="36" rx="10" fill="#FCF0CE" stroke="#D6A848" strokeWidth="1.8" />
      <text x="66" y="136" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#221F1D">民法總則</text>

      {/* Branch 1 being edited */}
      <rect x="162" y="80" width="66" height="32" rx="9" fill="#E6F2EC" stroke="#5E8E78" strokeWidth="1.8" />
      <text x="195" y="100" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#221F1D">意思表示</text>
      <rect x="162" y="64" width="54" height="14" rx="7" fill="#5E8E78" />
      <text x="189" y="74" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#FFFDF9">林 編輯中</text>

      {/* Branch 2 + Cursor 2 */}
      <rect x="162" y="152" width="88" height="32" rx="9" fill="#F9EBE5" stroke="#C67B5D" strokeWidth="1.6" />
      <text x="206" y="172" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#221F1D">行為能力</text>

      {/* Live Peer Cursor */}
      <g transform="translate(242, 174)">
        <path d="M0 0 L4 16 L8 11 L15 12 Z" fill="#C67B5D" stroke="#FFFDF9" strokeWidth="1.2" />
        <rect x="13" y="12" width="44" height="16" rx="8" fill="#C67B5D" />
        <text x="35" y="23" textAnchor="middle" fontSize="9" fontWeight="700" fill="#FFFDF9">陳同學</text>
      </g>

      {/* Footer Caption */}
      <text x="20" y="214" fontSize="10" fill="#6F675F">游標、拖曳、輸入、畫筆皆即時廣播，點擊右上角可看名單與手動同步</text>
    </g>
  </svg>
);

const AiGuideIllustration: React.FC = () => (
  <svg
    viewBox="0 0 760 250"
    className="w-full h-auto rounded-xl border border-line dark:border-night-line bg-paper dark:bg-night-ink"
    role="img"
    aria-label="AI API 導入 PDF 生成心智圖圖解：輸入 API Key、上傳 PDF 檔案、AI 解析並生成結構化心智圖"
  >
    <defs>
      <pattern id="guide-dots-ai" width="18" height="18" patternUnits="userSpaceOnUse">
        <circle cx="1.5" cy="1.5" r="1" fill="#C9C0B4" opacity="0.45" />
      </pattern>
      <marker id="guide-arrow-ai" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M 1 1 L 9 5 L 1 9 z" fill="#7C72A8" />
      </marker>
    </defs>

    <rect width="760" height="250" fill="url(#guide-dots-ai)" />

    {/* Stage 1: API Key Setup */}
    <g transform="translate(22, 24)">
      <rect x="0" y="0" width="218" height="202" rx="14" fill="#FFFDF9" stroke="#D8D0C4" strokeWidth="1.5" />
      <rect x="12" y="12" width="54" height="20" rx="10" fill="#ECE9F6" />
      <text x="39" y="26" textAnchor="middle" fontSize="11" fontWeight="700" fill="#5A4F8A">步驟 1</text>
      <text x="74" y="26" fontSize="12" fontWeight="700" fill="#221F1D">設定 AI API Key</text>

      {/* Provider Pills */}
      <rect x="14" y="44" width="58" height="22" rx="11" fill="#E7EEF6" stroke="#5C81A8" />
      <text x="43" y="59" textAnchor="middle" fontSize="10" fontWeight="700" fill="#3D5E82">Gemini</text>
      <rect x="78" y="44" width="58" height="22" rx="11" fill="#E6F2EC" stroke="#5E8E78" />
      <text x="107" y="59" textAnchor="middle" fontSize="10" fontWeight="700" fill="#2E6B50">OpenAI</text>
      <rect x="142" y="44" width="64" height="22" rx="11" fill="#ECE9F6" stroke="#7C72A8" />
      <text x="174" y="59" textAnchor="middle" fontSize="10" fontWeight="700" fill="#5A4F8A">OpenRouter</text>

      {/* Key Field */}
      <text x="14" y="86" fontSize="10" fontWeight="700" fill="#6F675F">API Key（僅存於本機瀏覽器）</text>
      <rect x="14" y="92" width="190" height="28" rx="7" fill="#FAF7F2" stroke="#D8D0C4" />
      <text x="24" y="110" fontSize="10.5" fontFamily="monospace" fill="#221F1D">AIzaSy•••••••••••••••</text>

      <text x="14" y="140" fontSize="10" fontWeight="700" fill="#6F675F">Base URL / 模型（可自由切換）</text>
      <rect x="14" y="146" width="190" height="24" rx="7" fill="#FAF7F2" stroke="#DFD8CE" />
      <text x="24" y="162" fontSize="10" fontFamily="monospace" fill="#6F675F">gemini-2.5-flash / gpt-4o</text>

      <text x="14" y="188" fontSize="9.5" fill="#5E8E78" fontWeight="600">🔒 金鑰不會上傳至共編房間</text>
    </g>

    {/* Arrow 1 -> 2 */}
    <path d="M244 125 L276 125" stroke="#7C72A8" strokeWidth="2.2" markerEnd="url(#guide-arrow-ai)" />

    {/* Stage 2: Upload PDF */}
    <g transform="translate(282, 24)">
      <rect x="0" y="0" width="194" height="202" rx="14" fill="#FFFDF9" stroke="#D8D0C4" strokeWidth="1.5" />
      <rect x="12" y="12" width="54" height="20" rx="10" fill="#F9EBE5" />
      <text x="39" y="26" textAnchor="middle" fontSize="11" fontWeight="700" fill="#A05237">步驟 2</text>
      <text x="74" y="26" fontSize="12" fontWeight="700" fill="#221F1D">匯入 PDF 講義</text>

      {/* Toolbar Highlight */}
      <rect x="14" y="44" width="166" height="28" rx="8" fill="#FAF7F2" stroke="#DFD8CE" />
      <rect x="20" y="49" width="72" height="18" rx="5" fill="#ECE9F6" stroke="#7C72A8" strokeWidth="1.2" />
      <text x="56" y="61" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#5A4F8A">✨ AI PDF</text>
      <text x="132" y="61" textAnchor="middle" fontSize="9.5" fill="#6F675F">匯出 PDF</text>

      {/* Dropzone */}
      <rect x="14" y="82" width="166" height="82" rx="10" fill="#FAF7F2" stroke="#C67B5D" strokeWidth="1.5" strokeDasharray="5 3" />
      <rect x="76" y="94" width="42" height="34" rx="6" fill="#F9EBE5" stroke="#C67B5D" strokeWidth="1.4" />
      <text x="97" y="115" textAnchor="middle" fontSize="11" fontWeight="800" fill="#A05237">PDF</text>
      <text x="97" y="146" textAnchor="middle" fontSize="10" fontWeight="700" fill="#221F1D">講義 / 論文 / 掃描檔</text>
      <text x="97" y="159" textAnchor="middle" fontSize="9" fill="#6F675F">自動解析文字與重點</text>

      <text x="16" y="185" fontSize="9.5" fill="#6F675F">於科目白板上方工具列點擊匯入</text>
    </g>

    {/* Arrow 2 -> 3 */}
    <path d="M480 125 L512 125" stroke="#7C72A8" strokeWidth="2.2" markerEnd="url(#guide-arrow-ai)" />

    {/* Stage 3: Auto-generated Mind Map */}
    <g transform="translate(518, 24)">
      <rect x="0" y="0" width="220" height="202" rx="14" fill="#FFFDF9" stroke="#D8D0C4" strokeWidth="1.5" />
      <rect x="12" y="12" width="54" height="20" rx="10" fill="#E6F2EC" />
      <text x="39" y="26" textAnchor="middle" fontSize="11" fontWeight="700" fill="#2E6B50">步驟 3</text>
      <text x="74" y="26" fontSize="12" fontWeight="700" fill="#221F1D">生成心智圖白板</text>

      {/* Mind Map Result */}
      <path d="M84 114 C 102 114, 102 74, 122 74" fill="none" stroke="#8B8176" strokeWidth="1.6" />
      <path d="M84 114 L 122 114" fill="none" stroke="#8B8176" strokeWidth="1.6" />
      <path d="M84 114 C 102 114, 102 154, 122 154" fill="none" stroke="#8B8176" strokeWidth="1.6" />

      <rect x="14" y="96" width="70" height="36" rx="9" fill="#FCF0CE" stroke="#D6A848" strokeWidth="1.8" />
      <text x="49" y="118" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#221F1D">核心主題</text>

      <rect x="122" y="60" width="84" height="26" rx="7" fill="#E6F2EC" stroke="#5E8E78" strokeWidth="1.4" />
      <text x="164" y="77" textAnchor="middle" fontSize="10" fontWeight="700" fill="#221F1D">一、定義概念</text>

      <rect x="122" y="101" width="84" height="26" rx="7" fill="#E7EEF6" stroke="#5C81A8" strokeWidth="1.4" />
      <text x="164" y="118" textAnchor="middle" fontSize="10" fontWeight="700" fill="#221F1D">二、重點比較</text>

      <rect x="122" y="142" width="84" height="26" rx="7" fill="#ECE9F6" stroke="#7C72A8" strokeWidth="1.4" />
      <text x="164" y="159" textAnchor="middle" fontSize="10" fontWeight="700" fill="#221F1D">三、考題整理</text>

      <text x="16" y="188" fontSize="9.5" fill="#6F675F">生成後可自由拖曳、增刪與多人共編</text>
    </g>
  </svg>
);

const BasicsGuideIllustration: React.FC = () => (
  <svg
    viewBox="0 0 760 270"
    className="w-full h-auto rounded-xl border border-line dark:border-night-line bg-paper dark:bg-night-ink"
    role="img"
    aria-label="Nodes 基本功能圖解：包含上方工具列、核心節點四向加號分支、拖曳連動子孫節點、外移刪除鈕、調整長寬、關連線與畫筆註記"
  >
    <defs>
      <pattern id="guide-dots-basics" width="18" height="18" patternUnits="userSpaceOnUse">
        <circle cx="1.5" cy="1.5" r="1" fill="#C9C0B4" opacity="0.45" />
      </pattern>
    </defs>

    <rect width="760" height="270" fill="url(#guide-dots-basics)" />

    {/* Top Toolbar Schematic */}
    <g transform="translate(26, 16)">
      <rect x="0" y="0" width="708" height="38" rx="12" fill="#FFFDF9" stroke="#D8D0C4" strokeWidth="1.4" />
      <rect x="12" y="7" width="66" height="24" rx="7" fill="#FCF0CE" stroke="#D6A848" />
      <text x="45" y="23" textAnchor="middle" fontSize="10" fontWeight="700" fill="#8D691E">+ 核心點</text>

      <rect x="86" y="7" width="64" height="24" rx="7" fill="#FAF7F2" stroke="#DFD8CE" />
      <text x="118" y="23" textAnchor="middle" fontSize="10" fontWeight="600" fill="#221F1D">關連線</text>

      <rect x="158" y="7" width="64" height="24" rx="7" fill="#FAF7F2" stroke="#DFD8CE" />
      <text x="190" y="23" textAnchor="middle" fontSize="10" fontWeight="600" fill="#221F1D">插圖片</text>

      <rect x="230" y="7" width="124" height="24" rx="7" fill="#E6F2EC" stroke="#5E8E78" />
      <text x="292" y="23" textAnchor="middle" fontSize="10" fontWeight="700" fill="#2E6B50">畫筆・螢光・橡皮擦</text>

      <rect x="362" y="7" width="96" height="24" rx="7" fill="#F9EBE5" stroke="#C67B5D" />
      <text x="410" y="23" textAnchor="middle" fontSize="10" fontWeight="700" fill="#A05237">色盤與字體</text>

      <rect x="466" y="7" width="78" height="24" rx="7" fill="#ECE9F6" stroke="#7C72A8" />
      <text x="505" y="23" textAnchor="middle" fontSize="10" fontWeight="700" fill="#5A4F8A">AI PDF</text>

      <rect x="552" y="7" width="74" height="24" rx="7" fill="#FAF7F2" stroke="#DFD8CE" />
      <text x="589" y="23" textAnchor="middle" fontSize="10" fontWeight="600" fill="#221F1D">匯出 PDF</text>

      <rect x="634" y="7" width="62" height="24" rx="7" fill="#221F1D" />
      <text x="665" y="23" textAnchor="middle" fontSize="10" fontWeight="700" fill="#FFFDF9">復原</text>
    </g>

    {/* Branch Curves */}
    <path d="M214 148 C 258 148, 260 98, 304 98" fill="none" stroke="#8B8176" strokeWidth="2" />
    <path d="M214 148 C 258 148, 260 192, 304 192" fill="none" stroke="#8B8176" strokeWidth="2" />
    <path d="M430 98 C 462 98, 462 84, 494 84" fill="none" stroke="#5E8E78" strokeWidth="1.8" />
    <path d="M430 98 C 462 98, 462 126, 494 126" fill="none" stroke="#5E8E78" strokeWidth="1.8" />

    {/* Curved Relation Line + Draggable Label */}
    <path d="M548 144 Q 565 184, 456 198" fill="none" stroke="#C67B5D" strokeWidth="2" strokeDasharray="5 4" />
    <rect x="506" y="168" width="84" height="22" rx="11" fill="#FFFDF9" stroke="#C67B5D" strokeWidth="1.4" />
    <text x="548" y="182" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#A05237">可拖曳說明</text>

    {/* Root Node with 4-way "+" buttons */}
    <g transform="translate(86, 124)">
      <rect x="0" y="0" width="128" height="48" rx="12" fill="#FCF0CE" stroke="#D6A848" strokeWidth="2" />
      <text x="64" y="29" textAnchor="middle" fontSize="13" fontWeight="700" fill="#221F1D">核心節點</text>
      {/* 4 directional + handles */}
      <circle cx="64" cy="-12" r="9" fill="#FFFDF9" stroke="#D6A848" strokeWidth="1.5" />
      <text x="64" y="-8" textAnchor="middle" fontSize="12" fontWeight="700" fill="#8D691E">+</text>
      <circle cx="64" cy="60" r="9" fill="#FFFDF9" stroke="#D6A848" strokeWidth="1.5" />
      <text x="64" y="64" textAnchor="middle" fontSize="12" fontWeight="700" fill="#8D691E">+</text>
      <circle cx="-12" cy="24" r="9" fill="#FFFDF9" stroke="#D6A848" strokeWidth="1.5" />
      <text x="-12" y="28" textAnchor="middle" fontSize="12" fontWeight="700" fill="#8D691E">+</text>
      <circle cx="140" cy="24" r="9" fill="#221F1D" />
      <text x="140" y="28" textAnchor="middle" fontSize="12" fontWeight="700" fill="#FFFDF9">+</text>
    </g>
    <text x="150" y="210" textAnchor="middle" fontSize="10" fontWeight="600" fill="#6F675F">滑過即可點四向 + 新增分支</text>

    {/* Subtree Group Dashed Highlight */}
    <rect x="296" y="62" width="320" height="90" rx="14" fill="none" stroke="#5E8E78" strokeWidth="1.3" strokeDasharray="5 4" />
    <text x="456" y="246" textAnchor="middle" fontSize="10" fill="#3B6B56" fontWeight="700">
      ✓ 拖曳父節點時，所有子孫節點會整組一起平移・新增分支自動平均展開
    </text>

    {/* Parent Branch Node with Outer Safe Delete + Resize Handle */}
    <g transform="translate(304, 78)">
      <rect x="0" y="0" width="126" height="40" rx="10" fill="#E6F2EC" stroke="#5E8E78" strokeWidth="1.8" />
      <text x="63" y="24" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#221F1D">父節點 (可調長寬)</text>
      {/* Safe outer top-right delete */}
      <circle cx="136" cy="-10" r="9" fill="#FCECE8" stroke="#B44C3B" strokeWidth="1.4" />
      <text x="136" y="-6" textAnchor="middle" fontSize="10" fontWeight="800" fill="#B44C3B">×</text>
      {/* Bottom-right resize handle */}
      <rect x="118" y="32" width="9" height="9" rx="2" fill="#FFFDF9" stroke="#5E8E78" strokeWidth="1.4" />
    </g>

    {/* Child Nodes */}
    <rect x="494" y="70" width="110" height="28" rx="8" fill="#E7EEF6" stroke="#5C81A8" strokeWidth="1.5" />
    <text x="549" y="88" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#221F1D">子節點 A</text>

    <rect x="494" y="112" width="110" height="28" rx="8" fill="#E7EEF6" stroke="#5C81A8" strokeWidth="1.5" />
    <text x="549" y="130" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#221F1D">子節點 B</text>

    {/* Image + Highlighter Sketch Node */}
    <g transform="translate(304, 174)">
      <rect x="0" y="0" width="150" height="46" rx="10" fill="#FFFDF9" stroke="#D8D0C4" strokeWidth="1.5" />
      <rect x="10" y="9" width="32" height="28" rx="5" fill="#E7EEF6" stroke="#5C81A8" />
      <circle cx="20" cy="18" r="3" fill="#D6A848" />
      <path d="M13 33 L22 23 L29 29 L34 24 L39 33 Z" fill="#5E8E78" opacity="0.7" />
      <text x="52" y="21" fontSize="10.5" fontWeight="700" fill="#221F1D">圖片節點</text>
      <text x="52" y="36" fontSize="9.5" fill="#6F675F">可縮放・可連關連線</text>
    </g>

    {/* Freehand Ink Stroke Accent */}
    <g transform="translate(632, 92)">
      <rect x="0" y="0" width="104" height="122" rx="12" fill="#FFFDF9" stroke="#DFD8CE" strokeWidth="1.3" />
      <text x="52" y="20" textAnchor="middle" fontSize="10" fontWeight="700" fill="#221F1D">自由手繪註記</text>
      <path d="M16 48 Q 36 30, 56 46 T 88 44" fill="none" stroke="#F7E38C" strokeWidth="10" strokeLinecap="round" opacity="0.85" />
      <path d="M18 48 Q 38 32, 58 48 T 86 44" fill="none" stroke="#B44C3B" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M22 76 C 38 64, 62 86, 84 72" fill="none" stroke="#5E8E78" strokeWidth="2.4" strokeLinecap="round" />
      <text x="52" y="102" textAnchor="middle" fontSize="9" fill="#6F675F">支援 Apple Pencil</text>
      <text x="52" y="114" textAnchor="middle" fontSize="9" fill="#6F675F">防掌觸誤判</text>
    </g>
  </svg>
);

const UserGuideModal: React.FC<UserGuideModalProps> = ({
  isOpen,
  initialTab = 'cloud',
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<GuideTabKey>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const currentIdx = GUIDE_TABS.findIndex((t) => t.key === activeTab);
  const activeMeta = GUIDE_TABS[currentIdx] ?? GUIDE_TABS[0];

  const handleStep = (delta: number) => {
    const nextIdx = (currentIdx + delta + GUIDE_TABS.length) % GUIDE_TABS.length;
    setActiveTab(GUIDE_TABS[nextIdx].key);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-ink/40 dark:bg-night-ink/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Nodes 使用說明"
          data-user-guide-modal="true"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[820px] max-h-[88dvh] flex flex-col rounded-2xl bg-surface dark:bg-night-slate border border-line dark:border-night-line shadow-nodes-modal overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-line dark:border-night-line bg-paper/70 dark:bg-night-elevated/60 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-rootFill dark:bg-night-elevated border border-rootStroke/60 dark:border-night-border flex items-center justify-center text-gold-deep dark:text-gold-radiant shrink-0">
                  <BookOpen className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-[16px] sm:text-[17px] font-bold text-ink dark:text-ink-paper-light truncate">
                    Nodes 使用說明與快速上手
                  </h2>
                  <p className="text-[12px] text-muted dark:text-ink-mist truncate">
                    雲端備份・Supabase 多人共編・AI 導入 PDF・白板功能圖文指南
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="關閉使用說明"
                data-user-guide-close="true"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-muted dark:text-ink-mist hover:text-ink dark:hover:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Chapter Tabs */}
            <div className="px-4 sm:px-5 pt-3 pb-2 border-b border-line/80 dark:border-night-line bg-surface dark:bg-night-slate shrink-0">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {GUIDE_TABS.map((tab) => {
                  const selected = tab.key === activeTab;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      data-guide-tab={tab.key}
                      onClick={() => setActiveTab(tab.key)}
                      className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-[12.5px] font-semibold transition-all border ${
                        selected
                          ? 'bg-ink dark:bg-ink-paper-light text-surface dark:text-night-ink border-ink dark:border-ink-paper-light shadow-sm'
                          : 'bg-paper/80 dark:bg-night-elevated/70 text-muted dark:text-ink-mist border-line dark:border-night-line hover:text-ink dark:hover:text-ink-paper-light'
                      }`}
                    >
                      {tab.icon}
                      <span className="truncate">{tab.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto nodes-custom-scroll px-5 py-4 space-y-4">
              {/* Chapter Intro Banner */}
              <div className="flex flex-col gap-0.5">
                <h3 className="text-[15.5px] font-bold text-ink dark:text-ink-paper-light">
                  {activeMeta.label}
                </h3>
                <p className="text-[13px] text-muted dark:text-ink-mist leading-relaxed">
                  {activeMeta.subtitle}
                </p>
              </div>

              {/* Tab 1: Cloud Backup */}
              {activeTab === 'cloud' && (
                <div className="space-y-4">
                  <CloudGuideIllustration />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl bg-paper/80 dark:bg-night-elevated/70 border border-line dark:border-night-line space-y-1.5">
                      <div className="inline-flex items-center gap-1.5 text-[12px] font-bold text-sageStroke dark:text-highlight-celadon">
                        <span>01</span>
                        <span>點擊右上角「登入」</span>
                      </div>
                      <p className="text-[12.5px] text-ink-soft dark:text-ink-paper-light leading-relaxed">
                        點擊畫面右上角的<strong>「登入」按鈕</strong>（登入後會顯示頭像與名稱），切換至「Google 雲端」分頁，即可管理個人雲端空間。
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-paper/80 dark:bg-night-elevated/70 border border-line dark:border-night-line space-y-1.5">
                      <div className="inline-flex items-center gap-1.5 text-[12px] font-bold text-blueStroke dark:text-mineral-cyan-soft">
                        <span>02</span>
                        <span>授權 Google 雲端硬碟</span>
                      </div>
                      <p className="text-[12.5px] text-ink-soft dark:text-ink-paper-light leading-relaxed">
                        點選「連結 Google 雲端硬碟」並完成授權，系統會在你的 Drive 自動建立專屬資料夾存放備份檔，完全不用架設伺服器。
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-paper/80 dark:bg-night-elevated/70 border border-line dark:border-night-line space-y-1.5">
                      <div className="inline-flex items-center gap-1.5 text-[12px] font-bold text-gold-deep dark:text-gold-radiant">
                        <span>03</span>
                        <span>備份與跨裝置還原</span>
                      </div>
                      <p className="text-[12.5px] text-ink-soft dark:text-ink-paper-light leading-relaxed">
                        平常編輯會自動存於本機與雲端；換平板或新電腦時，只要登入同一個 Google 帳號並按「重新載入」即可完整還原。
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-sageFill/60 dark:bg-night-elevated border border-sageStroke/40 dark:border-night-border text-[12.5px] text-ink-soft dark:text-ink-paper-light leading-relaxed">
                    <strong>小提醒：</strong> 若只想單機使用（不需要跟同學即時同步），綁定 Google 雲端硬碟或「本機資料夾」就非常足夠；需要多人同時編輯同一份白板時，再切換到下一頁設定 Supabase 共編即可。
                  </div>
                </div>
              )}

              {/* Tab 2: Realtime Collaboration + Supabase Links */}
              {activeTab === 'collab' && (
                <div className="space-y-4">
                  <CollabGuideIllustration />

                  {/* Supabase Direct Links Card */}
                  <div className="p-3.5 rounded-xl bg-sageFill/65 dark:bg-night-elevated border border-sageStroke/45 dark:border-night-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-[13px] font-bold text-ink dark:text-ink-paper-light">
                        Supabase 免費專案入口（共編資料庫）
                      </div>
                      <p className="text-[12px] text-muted dark:text-ink-mist">
                        免費方案即可支援讀書會群組即時同步；只需由群組長建立一次專案即可共用。
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href="https://supabase.com/dashboard"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ink dark:bg-ink-paper-light text-surface dark:text-night-ink text-[12px] font-semibold hover:opacity-90 transition-opacity"
                      >
                        <span>Supabase 控制台</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <a
                        href="https://supabase.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface dark:bg-night-slate border border-line dark:border-night-line text-ink dark:text-ink-paper-light text-[12px] font-semibold hover:bg-paper dark:hover:bg-night-elevated transition-colors"
                      >
                        <span>官網</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <a
                        href="https://supabase.com/docs/guides/getting-started"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface dark:bg-night-slate border border-line dark:border-night-line text-ink dark:text-ink-paper-light text-[12px] font-semibold hover:bg-paper dark:hover:bg-night-elevated transition-colors"
                      >
                        <span>入門文件</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>

                  {/* 4 Steps */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-xl bg-paper/80 dark:bg-night-elevated/70 border border-line dark:border-night-line space-y-1">
                      <div className="text-[12.5px] font-bold text-ink dark:text-ink-paper-light">
                        1. 填入專案金鑰並執行建表 SQL
                      </div>
                      <p className="text-[12px] text-muted dark:text-ink-mist leading-relaxed">
                        在 Supabase 建立專案後，將 <code className="font-mono text-ink dark:text-ink-paper-light">Project URL</code> 與{' '}
                        <code className="font-mono text-ink dark:text-ink-paper-light">anon public key</code> 貼入右上角「登入」視窗的「共編」分頁，再點「複製建表 SQL」貼到 Supabase 的 SQL Editor 執行一次。
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-paper/80 dark:bg-night-elevated/70 border border-line dark:border-night-line space-y-1">
                      <div className="text-[12.5px] font-bold text-ink dark:text-ink-paper-light">
                        2. 登入帳號並上傳本機筆記
                      </div>
                      <p className="text-[12px] text-muted dark:text-ink-mist leading-relaxed">
                        在「共編」分頁透過 Google 或 Email 登入。若原本在個人雲端或本機已經寫好一堆筆記，可直接在面板點「上傳至共編」一鍵同步成共編房間。
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-paper/80 dark:bg-night-elevated/70 border border-line dark:border-night-line space-y-1">
                      <div className="text-[12.5px] font-bold text-ink dark:text-ink-paper-light">
                        3. 分享 #房間碼 邀請同學加入
                      </div>
                      <p className="text-[12px] text-muted dark:text-ink-mist leading-relaxed">
                        把群組右上角的房間碼（例如 <code className="font-mono text-ink dark:text-ink-paper-light">LAW-2026</code>）貼給夥伴；夥伴連上同一個 Supabase 專案並在首頁輸入房間碼，即可直接進入共編。
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-paper/80 dark:bg-night-elevated/70 border border-line dark:border-night-line space-y-1">
                      <div className="text-[12.5px] font-bold text-ink dark:text-ink-paper-light">
                        4. 查看在線名單與即時狀態
                      </div>
                      <p className="text-[12px] text-muted dark:text-ink-mist leading-relaxed">
                        白板上會即時顯示每位夥伴的彩色游標與正在編輯的節點；點擊右上角「在線人數」可查看目前在線名單，也可隨時按「立即同步」強制對齊最新內容。
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 3: AI API PDF Import */}
              {activeTab === 'ai' && (
                <div className="space-y-4">
                  <AiGuideIllustration />

                  {/* API Key Links */}
                  <div className="p-3.5 rounded-xl bg-lavFill/70 dark:bg-night-elevated border border-lavStroke/45 dark:border-night-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-[13px] font-bold text-ink dark:text-ink-paper-light">
                        取得 AI API Key（支援多家模型，不限單一廠商）
                      </div>
                      <p className="text-[12px] text-muted dark:text-ink-mist">
                        推薦使用 Gemini（免費額度高、直接讀 PDF 效果好）或 OpenRouter 自由切換模型。
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href="https://aistudio.google.com/apikey"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ink dark:bg-ink-paper-light text-surface dark:text-night-ink text-[12px] font-semibold hover:opacity-90 transition-opacity"
                      >
                        <span>Google AI Studio</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <a
                        href="https://platform.openai.com/api-keys"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface dark:bg-night-slate border border-line dark:border-night-line text-ink dark:text-ink-paper-light text-[12px] font-semibold hover:bg-paper dark:hover:bg-night-elevated transition-colors"
                      >
                        <span>OpenAI</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <a
                        href="https://openrouter.ai/keys"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface dark:bg-night-slate border border-line dark:border-night-line text-ink dark:text-ink-paper-light text-[12px] font-semibold hover:bg-paper dark:hover:bg-night-elevated transition-colors"
                      >
                        <span>OpenRouter</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl bg-paper/80 dark:bg-night-elevated/70 border border-line dark:border-night-line space-y-1">
                      <div className="text-[12.5px] font-bold text-ink dark:text-ink-paper-light">
                        1. 填入你的 API Key
                      </div>
                      <p className="text-[12px] text-muted dark:text-ink-mist leading-relaxed">
                        點擊右上角<strong>「登入」</strong>按鈕 → 切換到 <strong>AI</strong> 分頁，貼上 API Key 並選擇（或自訂）模型與 Base URL，按下儲存即可生效。
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-paper/80 dark:bg-night-elevated/70 border border-line dark:border-night-line space-y-1">
                      <div className="text-[12.5px] font-bold text-ink dark:text-ink-paper-light">
                        2. 白板內一鍵匯入 PDF
                      </div>
                      <p className="text-[12px] text-muted dark:text-ink-mist leading-relaxed">
                        進入任一科目白板後，點擊上方工具列的<strong>「AI 導入 PDF」</strong>按鈕並選擇講義檔，AI 會自動擷取章節架構與核心重點。
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-paper/80 dark:bg-night-elevated/70 border border-line dark:border-night-line space-y-1">
                      <div className="text-[12.5px] font-bold text-ink dark:text-ink-paper-light">
                        3. 隱私與安全說明
                      </div>
                      <p className="text-[12px] text-muted dark:text-ink-mist leading-relaxed">
                        API Key 只保存在你的裝置瀏覽器中，直接從瀏覽器呼叫 AI 供應商，不會經過第三方伺服器，也不會外洩給房間內其他同學。
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 4: Basics & Shortcuts */}
              {activeTab === 'basics' && (
                <div className="space-y-4">
                  <BasicsGuideIllustration />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-xl bg-paper/80 dark:bg-night-elevated/70 border border-line dark:border-night-line space-y-2">
                      <div className="text-[13px] font-bold text-ink dark:text-ink-paper-light flex items-center gap-1.5">
                        <LayoutGrid className="w-4 h-4 text-sageStroke dark:text-highlight-celadon" />
                        <span>三層結構與白板核心功能</span>
                      </div>
                      <ul className="space-y-1.5 text-[12px] text-muted dark:text-ink-mist leading-relaxed list-disc pl-4">
                        <li>
                          <strong className="text-ink dark:text-ink-paper-light">大廳 → 科目球 → 白板：</strong>
                          大廳可輸入房間碼或新增群組；群組內支援最多 16 顆不同色系科目球，可自由縮放調整視覺格局。
                        </li>
                        <li>
                          <strong className="text-ink dark:text-ink-paper-light">智慧分支與整組平移：</strong>
                          滑過節點點四向 <code className="font-mono">+</code> 即可平均展開分支；拖曳任一父節點會連帶底下所有子孫節點一起移動。
                        </li>
                        <li>
                          <strong className="text-ink dark:text-ink-paper-light">節點自訂與防誤刪：</strong>
                          支援拖曳右下角調整長寬、自訂節點與文字色盤，刪除鈕獨立外移至右上角避免與新增按鈕誤觸。
                        </li>
                        <li>
                          <strong className="text-ink dark:text-ink-paper-light">圖片、關連線與手繪：</strong>
                          可插入可縮放圖片並拉關連線、拖曳關連線弧度與文字位置；內建畫筆／螢光筆／橡皮擦與 PDF 匯出。
                        </li>
                      </ul>
                    </div>

                    <div className="p-3.5 rounded-xl bg-paper/80 dark:bg-night-elevated/70 border border-line dark:border-night-line space-y-2">
                      <div className="text-[13px] font-bold text-ink dark:text-ink-paper-light flex items-center gap-1.5">
                        <Keyboard className="w-4 h-4 text-blueStroke dark:text-mineral-cyan-soft" />
                        <span>常用快捷鍵與平板手勢</span>
                      </div>
                      <div className="space-y-1.5 text-[12px]">
                        <div className="flex items-center justify-between gap-2 py-1 border-b border-line/60 dark:border-night-line/80">
                          <span className="text-muted dark:text-ink-mist">在目前節點後新增子節點</span>
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface dark:bg-night-slate border border-line dark:border-night-line text-ink dark:text-ink-paper-light">
                            Ctrl+D / Cmd+D
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 py-1 border-b border-line/60 dark:border-night-line/80">
                          <span className="text-muted dark:text-ink-mist">在父節點新增同層子節點</span>
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface dark:bg-night-slate border border-line dark:border-night-line text-ink dark:text-ink-paper-light">
                            Ctrl+S / Cmd+S
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 py-1 border-b border-line/60 dark:border-night-line/80">
                          <span className="text-muted dark:text-ink-mist">編輯文字 / 主動換行</span>
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface dark:bg-night-slate border border-line dark:border-night-line text-ink dark:text-ink-paper-light">
                            雙擊節點 / Shift+Enter
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 py-1 border-b border-line/60 dark:border-night-line/80">
                          <span className="text-muted dark:text-ink-mist">完成並保存編輯</span>
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface dark:bg-night-slate border border-line dark:border-night-line text-ink dark:text-ink-paper-light">
                            Enter / 點空白處
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 py-1 border-b border-line/60 dark:border-night-line/80">
                          <span className="text-muted dark:text-ink-mist">複選節點並複製貼上</span>
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface dark:bg-night-slate border border-line dark:border-night-line text-ink dark:text-ink-paper-light">
                            Shift+點選 / Ctrl+C, V
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 py-1 border-b border-line/60 dark:border-night-line/80">
                          <span className="text-muted dark:text-ink-mist">復原上一步</span>
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface dark:bg-night-slate border border-line dark:border-night-line text-ink dark:text-ink-paper-light">
                            Ctrl+Z / Cmd+Z
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 py-1">
                          <span className="text-muted dark:text-ink-mist">平板 / 手機瀏覽與手寫</span>
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface dark:bg-night-slate border border-line dark:border-night-line text-ink dark:text-ink-paper-light">
                            雙指縮放・Apple Pencil
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer Navigation */}
            <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-line dark:border-night-line bg-paper/70 dark:bg-night-elevated/60 shrink-0">
              <button
                type="button"
                onClick={() => handleStep(-1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-line dark:border-night-line bg-surface dark:bg-night-slate text-[12.5px] font-medium text-ink dark:text-ink-paper-light hover:bg-paper dark:hover:bg-night-elevated transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>上一章</span>
              </button>

              <div className="flex items-center gap-1.5">
                {GUIDE_TABS.map((tab, idx) => (
                  <button
                    key={tab.key}
                    type="button"
                    aria-label={`跳至第 ${idx + 1} 章：${tab.label}`}
                    onClick={() => setActiveTab(tab.key)}
                    className={`h-2 rounded-full transition-all ${
                      tab.key === activeTab
                        ? 'w-6 bg-ink dark:bg-ink-paper-light'
                        : 'w-2 bg-borderStrong dark:bg-night-border hover:bg-muted'
                    }`}
                  />
                ))}
              </div>

              {currentIdx < GUIDE_TABS.length - 1 ? (
                <button
                  type="button"
                  onClick={() => handleStep(1)}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-ink dark:bg-ink-paper-light text-surface dark:text-night-ink text-[12.5px] font-semibold hover:opacity-90 transition-opacity"
                >
                  <span>下一章</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-ink dark:bg-ink-paper-light text-surface dark:text-night-ink text-[12.5px] font-semibold hover:opacity-90 transition-opacity"
                >
                  <span>開始使用</span>
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default UserGuideModal;
