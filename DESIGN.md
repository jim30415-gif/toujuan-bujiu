# Design System: 「偷卷不揪」 (Tōu Juǎn Bù Jiū)

**Project ID:** `toujuan-bujiu-stitch-v1`  
**Platform:** Web Application (Desktop-first `1440px` / `2560px`, responsive down to `375px`)  
**Style-Guide Source:** `resources/style-guide.json`  
**Methodology:** Google Stitch Semantic Design System (`design-md`) × Anti-Generic Craft Standard (`taste-design`)

| Taste Calibration Dial | Level | Application in 「偷卷不揪」 |
| :--- | :---: | :--- |
| **Creativity** | `9` | Song-Dynasty scholar's study metaphor translated into tactile web software: physical bamboo scroll unrolling, 15 bespoke Shuimo ink-wash floating islands, and Regular Script calligraphy mind-mapping. |
| **Density** | `3 → 5` | Gallery-airy (`3`) on the initial Bamboo Scroll Desk and Floating Ink Islands Realm; balanced studio ergonomics (`5`) on the Mind-Map Whiteboard Canvas. |
| **Variance** | `8` | Asymmetric negative space on the desk, organic cloud-constellation archipelago (never a rigid grid), and radial 4-directional fan mind-map growth. |
| **Motion Intent** | `8` | Weighty spring physics, staggered bamboo slip unrolling, golden portal bloom transitions, and compositor-only perpetual cloud/island/skiff drift. |

---

## 1. Visual Theme & Atmosphere

**宋代文人書齋與水墨留白美學 / Song-Dynasty Scholar's Sanctuary & Shuimo Negative-Space Aesthetic**

「偷卷不揪」 (*Tōu Juǎn Bù Jiū*) is a real-time collaborative study-note mind-map sanctuary crafted as an interactive Chinese ink-wash scroll rather than a sterile SaaS utility. The interface evokes the quiet hush of a sunlit wooden writing table covered with warm milk-white Xuan rice paper (`宣紙留白`), where aged bamboo slips (`竹簡`), sculpted Duanyan inkstone (`端硯`), mist-shrouded ink islands (`水墨浮島`), and Regular Script (`正楷`) brushstrokes transform collective study into a tactile, contemplative ritual.

The overall mood is **serene, atmospheric, tactile, and deeply intentional**. Light mode bathes the workspace in warm handmade paper tones with whisper-soft natural pigment accents; Dark mode ("松煙夜讀 / Pine-Soot Night Study") shifts seamlessly into a tranquil, lantern-lit charcoal soot study table without harsh digital contrast.

### The Zero-Text Initial Landing Canvas Rule (`零文字初始書案規範`)
To honor classical Chinese *liúbái* (`留白`, deliberate emptiness) and create an unmistakable, gallery-grade first impression, **Screen 1 (Initial Bamboo Scroll Desk) MUST contain ZERO text on initial load**:
- **No** hero headline, brand wordmark, tagline, or marketing copy.
- **No** instructional hints ("點擊展開竹簡", "Click to unroll", "Scroll to explore", or bouncing arrows).
- **Only four quiet physical artifacts** inhabit the milk-white Xuan rice paper (`#FAF6EE`):
  1. A silk-cord-bound rolled bamboo scroll resting gracefully along the right side of the viewport, leaving generous open blank space across the center-left for horizontal unrolling.
  2. A sculpted inkstone paired with a resting calligraphy brush (`端硯與毛筆`) nestled in the bottom-right corner (serving as the study settings & night-study theme anchor).
  3. A minimal ink-wash cloud glyph (`祥雲雲端圖示`) floating quietly in the top-right corner (account & real-time cloud synchronization anchor).
  4. Whisper-soft radial warmth and fixed SVG rice-paper grain across the full viewport.
- Text enters the experience **only after user agency**—when the scholar unrolls the bamboo scroll to reveal vertical `正楷` study-group titles inscribed on each bamboo slip.

---

## 2. Color Palette & Roles

Every hue is calibrated from natural mineral pigments, cured bamboo, pine-soot ink, and handmade Xuan paper. Saturation stays strictly below 80% so the canvas remains restful during multi-hour study sessions.

### Paper & Study Surfaces (`紙墨基底`)
- **Milk-White Xuan Rice Paper** (`xuan-paper`: `#FAF6EE`) — Primary light-mode background canvas across the Bamboo Scroll Desk, Floating Ink Islands Realm, and Mind-Map Whiteboard. Delivers organic warmth without clinical blue-white glare.
- **Warm Parchment Surface** (`xuan-warm`: `#F2EBDC`) — Secondary container fill for subtle recessed panels, modal headers, toolbar hover pills, and mounted canvas matting.
- **Crisp Elevated Paper** (`xuan-elevated`: `#FFFDF9`) — Floating studio toolbars, mind-map node surfaces, modal cards, and floating action buttons in light mode.
- **Deep Pine-Soot Night Ink** (`night-ink`: `#161614`) — Primary dark-mode study surface ("松煙夜讀"), evoking aged pine-soot inkstone rather than harsh pure black.
- **Dark Slate Study Panel** (`night-slate`: `#21201D`) — Elevated dark-mode floating toolbars, dialog cards, and node containers.

### Ink Typography & Hairlines (`濃淡墨階`)
- **Charcoal Pine-Soot Ink** (`ink-deep`: `#1E1D1B`) — Primary calligraphy text, active icons, root mind-map typography, and primary strokes on light paper. Never pure `#000000`.
- **Diluted Wash Ink** (`ink-wash`: `#5C5A54`) — Secondary text, branch metadata, muted toolbar icons, and modal descriptions.
- **Ink Mist** (`ink-mist`: `#8F8B82`) — Tertiary captions, placeholder cues (`請輸入文本` hint contrast), canvas coordinate indicators, and hairline branch guides.
- **Whisper Ink Hairline** (`border-hairline`: `rgba(30, 29, 27, 0.10)`) — Subtle `1px` structural borders on floating toolbars, mind-map cards, inputs, and section dividers. (Dark mode counterpart: `rgba(237, 231, 218, 0.12)`.)

### Tactile Bamboo Spectrum (`竹簡色譜`)
- **Sunlit Cured Bamboo** (`bamboo-light`: `#DFCCA2`) — Highlight ridge along each bamboo slip's cylindrical bevel and rolled scroll crest.
- **Aged Bamboo Body** (`bamboo-mid`: `#C8AE78`) — Primary midtone body of unrolled bamboo slips and binding accents.
- **Carved Bamboo Node** (`bamboo-deep`: `#8E7342`) — Bamboo node grooves, slip edge shadows, silk cord bindings, and mounted painting outer frames.

### Single Primary Accent & Curated Scholar Pigments (`金光主調與傳統色`)
- **Burnished Radiant Gold** (`gold-radiant`: `#D4A23A`) — **Sole primary interactive accent.** Used for golden portal entry blooms, focused input rings, active node focus halos, and AI mind-map synthesis highlights.
- **Luminous Gold Aura** (`gold-glow`: `#F5DC8B`) — Soft radial veil during golden portal zoom transitions and warm translucent highlighter ink option.
- **Traditional Cinnabar Seal** (`cinnabar`: `#B33A2B`) — Used sparingly like a scholar's carved seal stamp (`朱砂落款`) for identity chops, selected accent ink swatch, and destructive confirmation actions.
- **Mineral Celadon-Cyan** (`mineral-cyan`: `#346273`) — Stone-blue mineral ink wash reserved for cross-branch mind-map relation arcs, live cloud sync pulse indicators, and optional brush ink.
- **Muted Pine Jade** (`pine-jade`: `#3B6B52`) — Calm botanical mineral green offered as a brush/highlighter annotation pigment and positive sync confirmation.

### Banned Color Patterns
- Pure `#000000` black or stark `#FFFFFF` un-tinted page backgrounds.
- AI purple/indigo/violet neon gradients or luminous neon outer button glows.
- Oversaturated accents exceeding 80% saturation.
- Clashing cool gray and warm beige neutrals within the same surface stack.

---

## 3. Typography Rules

Traditional Chinese Regular Script (`正楷書法字`) anchors the cultural soul of 「偷卷不揪」, paired with refined Song-style editorial serif, legible humanist sans-serif for studio UI controls, and crisp monospace for technical data.

### Font Stacks (Synced Across `style-guide.json` & Tailwind)
- **Calligraphy Regular Script (`kaiti` / 正楷書法字):**  
  `["LXGW WenKai TC", "BiauKai", "DFKai-SB", "Kaiti TC", "STKaiti", "KaiTi", "Noto Serif TC", "serif"]`  
  Used exclusively for vertical bamboo slip group names (`writing-mode: vertical-rl; text-orientation: upright;`), floating island subject titles, and **all mind-map whiteboard node text and relation labels**.
- **Editorial Serif (`editorial` / 宋體標題):**  
  `["Noto Serif TC", "Songti TC", "PMingLiU", "serif"]`  
  Used for modal dialog titles (`建立共筆群組` / `加入群組`), realm headers, and composed empty-state poetry.
- **Interface Sans (`sans` / 介面無襯線):**  
  `["Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "sans-serif"]`  
  Used for floating toolbar labels, tooltips, form labels, helper text, and compact action buttons. Never smaller than `14px` (`0.875rem`) for readable UI body; `16px` (`1rem`) minimum on `<input>` and `<textarea>` to prevent iOS Safari auto-zoom.
- **Technical Monospace (`mono` / 等寬字體):**  
  `["JetBrains Mono", "ui-monospace", "monospace"]`  
  Used with `font-variant-numeric: tabular-nums` for group invite codes, canvas zoom percentages (`100%`), island slot counters (`15/15`), and PDF page numbers.

### Hierarchy & Spacing Discipline
- **Bamboo Slip Vertical Titles (`kaiti`):** `22px–24px` (`1.375rem–1.5rem`), weight `500`, generous vertical tracking (`0.18em`), crisp `ink-deep` (`#1E1D1B`) shifting to glowing `gold-radiant` (`#D4A23A`) upon portal activation.
- **Mind-Map Root Node (`kaiti`):** Default `24px` (`1.5rem`), weight `600`, letter-spacing `0.04em`, line-height `1.45`, initial editable placeholder `"請輸入文本"`.
- **Mind-Map Child Nodes (`kaiti`):** User-adjustable scale presets — 小 (`14px`), 中 (`18px`, default), 大 (`24px`), 特大 (`32px`) — relaxed line-height `1.55`, max reading width `32ch` per node to keep branch silhouettes airy.
- **Cross-Branch Relation Labels (`kaiti`):** `13px–14px`, `mineral-cyan` (`#346273`), seated cleanly on a translucent Xuan paper pill directly underneath the dashed relation curve midpoint.
- **Modal Headings (`editorial`):** `clamp(1.25rem, 2vw, 1.5rem)`, weight `600`, tight tracking `-0.01em`.
- **Banned Fonts:** `Inter`, `Roboto`, generic Western serifs (`Times New Roman`, `Georgia`, `Garamond`, `Palatino`), and novelty brush fonts with illegible stroke overlaps.

---

## 4. Component Stylings

### Rolled Bamboo Scroll & Horizontal Slips (`竹簡卷軸與單簡`)
- **Rolled Resting State (Right Edge):** Cylindrical cured bamboo scroll (`68px–84px` diameter, `360px–420px` tall) rendered with cylindrical horizontal bevel gradients (`bamboo-light` `#DFCCA2` → `bamboo-mid` `#C8AE78` → `bamboo-deep` `#8E7342`), exposed spiral scroll-end cross-section at top and bottom, and a woven crimson-brown silk binding cord tied neatly at center. Casts a realistic grounded desk shadow (`0 20px 38px -12px rgba(92, 72, 39, 0.28)`).
- **Expanded Horizontal Slips:** Unrolls smoothly right-to-left across the blank center-left canvas. Each slip is a tall vertical slat (`60px` wide × `340px` tall) with subtly chamfered corners (`4px`), woven horizontal silk binding lines across top and bottom thirds (`bamboo-deep` cord notches), fine vertical fiber grain, and centered vertical `kaiti` calligraphy.
- **Empty Slip (`空白竹簡`) & `+` Adder Slip (`增簡鈕`):** An uninscribed bamboo slip invites creating or joining a study group on click; the leftmost trailing slip displays a subtly engraved `+` glyph (`ink-wash` `#5C5A54`) that appends a fresh empty slip when clicked.

### Desk Anchors: Inkstone + Brush & Cloud Icon (`端硯毛筆與雲端圖示`)
- **Bottom-Right Inkstone & Brush:** Hand-crafted SVG Duanyan inkstone (`端硯`) with glossy pine-soot ink pool (`#1E1D1B`) and an angled wooden calligraphy brush (`狼毫`) resting along its rim. Acts as a tactile `56px+` interactive trigger for toggling Night-Study dark mode (`松煙夜讀`) and desk preferences without any visible text label.
- **Top-Right Ink-Wash Cloud Icon:** Minimalist calligraphic cloud silhouette (`祥雲`, `44px × 44px` minimum hit target) rendered in soft `ink-wash` (`#5C5A54`) stroke with a quiet `6px` `mineral-cyan` (`#346273`) sync presence dot when connected to real-time collaboration. Opens the account & sync popover on click.

### Floating Ink Islands, Flying Skiffs & Brush FAB (`水墨浮島、飛舟與毛筆按鈕`)
- **Floating Ink Islands (Up to 15 Distinct Silhouettes):** Each subject is represented as a unique hand-crafted Shuimo floating mountain island emerging from layered translucent cloud mist (`雲嵐`). Silhouettes vary organically (twin scholars' peaks, lone pine crag, waterfall cliff, bamboo terrace, crescent stone arch, misty pavilion ridge) using multi-layered pine-soot ink gradients (`ink-deep` → `ink-wash` → `ink-mist`) and subtle `mineral-cyan` mineral tinting. Each island displays its Traditional Chinese subject name in crisp `kaiti` accompanied by a small `cinnabar` (`#B33A2B`) stamp accent.
- **Flying Skiffs (`飛舟`):** Miniature ink-wash wooden sky-boats (`22px–30px` long) with trailing mist ribbons cruising continuously along gently arched trajectories between islands, lending life to the collaborative study realm.
- **Bottom-Right Small Ink Brush FAB:** Circular floating action button (`56px × 56px`, pill-shaped `9999px`) in `xuan-elevated` (`#FFFDF9`) / `night-slate` (`#21201D`) with `1px` `border-hairline` and diffused ink shadow (`0 12px 28px -8px rgba(30, 29, 27, 0.18)`), centered around a fine-tip calligraphic ink brush SVG. Clicking summons a new subject island (capped strictly at 15 islands; transitions to a muted disabled state with clear capacity indicator at `15/15`).

### Calligraphy Mind-Map Nodes, 4-Directional Handles & Cross-Branch Relations
- **Mind-Map Nodes:** Softly rounded parchment cards (`8px` radius) filled with `xuan-elevated` (`#FFFDF9`) in light mode or `night-slate` (`#21201D`) in dark mode, framed by `1px` `border-hairline` and whisper-soft ambient shadow (`0 4px 16px -4px rgba(30, 29, 27, 0.08)`). Active/selected nodes display a crisp `1.5px` `gold-radiant` (`#D4A23A`) stroke and gentle `gold-glow` ring (`0 0 0 4px rgba(212, 162, 58, 0.16)`). Initial center root node displays `"請輸入文本"` in `kaiti`.
- **4-Directional `+` Handles:** Positioned cleanly on the North, East, South, and West midpoints (`10px` outside the node border) as `22px` circular ink buttons (`xuan-elevated` fill, `1px` `bamboo-deep` / `gold-radiant` border). Clicking any directional `+` creates a child branch on that side and recalculates sibling angles into an **evenly-spread fan layout** (`扇形均佈展開`) joined by smooth ink-tapered cubic Bézier curves.
- **Cross-Branch Relation Lines:** Curved dashed cubic Bézier connectors (`1.75px` stroke, `stroke-dasharray: 5 5`) in `mineral-cyan` (`#346273`) with subtle open-chevron arrowheads linking any two nodes across separate branches. An editable inline `kaiti` text input floats cleanly **directly underneath the midpoint of the curve**, backed by a translucent `xuan-paper` pill so it remains legible without obscuring the stroke.

### Top Floating Studio Toolbar & Mounted Canvas Image Frame (`懸浮工具列與裝裱畫框`)
- **Top Floating Toolbar:** Horizontally centered pill-soft bar (`14px` corner radius, `52px` height) in `xuan-elevated` at 92% opacity with `backdrop-filter: blur(12px)`, `1px` `border-hairline`, and diffused shadow (`0 12px 32px -10px rgba(30, 29, 27, 0.12)`). Organized into 5 crisp functional segments separated by vertical `1px` hairline dividers:
  1. **Typography Controls:** Font size preset selector (`小 / 中 / 大 / 特大`) + ink pigment swatches (`ink-deep`, `cinnabar`, `mineral-cyan`, `pine-jade`, `gold-radiant`, `ink-wash`).
  2. **Annotation Tools:** Select pointer (`選取`), Calligraphy Brush (`毛筆`), Translucent Highlighter (`螢光筆`), and Eraser (`橡皮擦`).
  3. **Media Insertion:** Insert Canvas-Framed Image (`畫框插圖`).
  4. **Document Export:** Export Whiteboard as PDF (`匯出 PDF`).
  5. **AI Synthesis:** AI PDF-to-Mind-Map Import (`AI 匯入 PDF`), highlighted with a subtle `gold-radiant` (`#D4A23A`) border accent and warm parchment hover tint.
- **Mounted Chinese Canvas Frame (`.mounted-canvas-frame`):** Images inserted onto the whiteboard are mounted inside a classical silk-brocade mat (`linear-gradient(135deg, #EFE5D1 0%, #F9F4E8 50%, #E7D9BE 100%)`), framed by a `2px` `bamboo-deep` (`rgba(142, 115, 66, 0.55)`) border, crisp inner parchment mat (`inset 0 0 0 4px rgba(250, 246, 238, 0.85)`), and grounded drop shadow. Resizable from corner handles without overlapping text.

### Buttons, Modals, Inputs, Loaders & Empty States
- **Buttons:** Flat surfaces with tactile press feedback (`scale(0.97)` on `:active`, `150ms var(--ease-out)`), gently rounded corners (`8px`). Primary CTA uses `ink-deep` (`#1E1D1B`) with `xuan-paper` (`#FAF6EE`) text or burnished `gold-radiant` (`#D4A23A`) for highlight confirmation; secondary buttons use transparent fill with `1px` `border-hairline`. Never use neon outer glows.
- **Modals (Create/Join Group, Add Subject, AI PDF Import):** Generously rounded (`16px`), `xuan-elevated` (`#FFFDF9`) surface over a soft warm scrim (`rgba(22, 22, 20, 0.36)` with `blur(4px)`), internal padding `28px–32px`, `1px` `border-hairline`.
- **Inputs:** Labels positioned cleanly above inputs (`0.5rem` gap), `8px` radius, `xuan-paper` fill transitioning to `xuan-elevated` on focus, `1.5px` `gold-radiant` (`#D4A23A`) focus border with whisper aura, inline error messages below in `cinnabar` (`#B33A2B`). No floating placeholder labels.
- **Loaders:** Organic ink-wash horizontal shimmer skeletons matching target node/card dimensions (during AI PDF parsing or cloud sync). Never circular spinners.
- **Empty States:** Composed minimal Shuimo illustrations (e.g., lone bamboo slip or single cloud peak) with restrained Traditional Chinese guidance—never bare `"No data"` strings.

---

## 5. Layout Principles

### Viewport & Full-Bleed Canvas Architecture
- **True Mobile-Safe Full Height:** Every full-screen stage strictly uses `min-h-[100dvh]` and `h-[100dvh]` (never `100vh`) paired with `overscroll-behavior: none` so iOS/Android address bars and rubber-band overscroll never disrupt drawing or unrolling.
- **No Overlapping Spatial Zones:** Persistent chrome (cloud icon, inkstone, return seal, floating toolbar, brush FAB) occupies dedicated outer edge margins (`20px–28px` insets), never colliding with interactive bamboo slips, floating islands, or the central mind-map tree.

### Screen-by-Screen Spatial Blueprints
1. **Screen 1 — Bamboo Scroll Desk:** Asymmetric right-anchored composition. On initial load, the tied scroll anchors at `right: clamp(2.5rem, 8vw, 7rem)` vertically centered, leaving the entire left-to-center 70% canvas as untouched Xuan negative space. Upon unrolling, slips unfold horizontally right-to-left inside an overscroll-contained track (`bamboo-track-scroll`), preserving clean margins above and below for hover levitation (`24px` headroom).
2. **Screen 2 — Floating Ink Islands Realm:** Expansive open-sky archipelago stage (`max-w-[1600px]` fluid centered viewport with smooth horizontal/vertical pan breathing room on smaller screens). The 15 islands occupy pre-balanced non-overlapping organic coordinates arranged in 3 undulating cloud strata (upper distant peaks, mid heroic peaks, lower foreground outcrops) with clear flight corridors for flying skiffs (`飛舟`).
3. **Screen 3 — Mind-Map Whiteboard Canvas:** Infinite pannable/zoomable full-bleed canvas (`z-0`) supporting smooth freehand annotation layer (`z-10`) and interactive `正楷` node/relation layer (`z-20`). Floating top studio toolbar sits centered at `top: 16px` (`z-30`, max-width `calc(100vw - 32px)`), flanked by a minimal top-left return seal (`返回仙島`) and top-right sync/theme anchor.

### Responsive Breakpoints & Touch Craft (`375px`, `768px`, `1024px`, `1440px`, `2560px`)
- **Touch Targets:** Every interactive trigger (cloud icon, inkstone, brush FAB, toolbar buttons, modal actions) maintains at least `44px × 44px` hit area with `touch-action: manipulation`.
- **Tablet & Mobile Collapse (`< 768px`):**
  - Screen 1 bamboo track switches to smooth touch-momentum horizontal scrolling with `snap-x` alignment while keeping the initial right-anchored scroll well-proportioned.
  - Screen 2 archipelago scales fluidly into an organic scrollable cloud stream without overlapping island hitboxes or horizontal viewport breakage.
  - Screen 3 top floating toolbar becomes a clean horizontally scrollable pill rail with safe-area padding (`env(safe-area-inset-top)`), and all modal dialogs collapse strictly to single-column full-width sheets (`padding: 1.25rem`).

---

## 6. Motion & Interaction

Every animation mirrors the natural physics of cured bamboo, rising mist, wet ink on Xuan paper, and liquid-smooth Apple-grade gesture transitions.

### Explicit Timing & Spring Tokens
```css
:root {
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);       /* Primary deceleration: hover lift, node spawn, popovers */
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);  /* Symmetrical choreography: scroll unroll, portal zoom */
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);   /* Apple sheet & modal entrance/dismissal */
}
```
- **Spring Physics (Motion / React):** `stiffness: 140, damping: 20` (weighty, poised physical settle with zero frantic wobble).
- **Apple Fluid Spring Equivalent:** `duration: 0.45, bounce: 0.18` (natural momentum for drawers, bamboo slip expansion, and node fan redistribution).

### Signature Interaction Choreographies
1. **Bamboo Scroll Unrolling (`竹簡展卷`):** Clicking the tied scroll dissolves the silk tie opacity (`180ms`) and unfolds bamboo slips right-to-left with staggered cascade delays (`calc(var(--index) * 45ms)`), animating strictly `transform: translate3d(...) scaleX(...)` and `opacity` via `--ease-in-out`.
2. **Hover-Gated Bamboo Levitation (`懸浮提簡`):** Wrapped in `@media (hover: hover) and (pointer: fine)` so touch devices never suffer sticky hover states. Hovering a slip lifts it smoothly `translateY(-20px) scale(1.03)` (`220ms var(--ease-out)`) with deepened warm bamboo shadow.
3. **Golden Light Portal Zoom (`金光入界`):** Clicking an inscribed bamboo slip or floating ink island illuminates its `kaiti` calligraphy with a burnished gold bloom (`#D4A23A` + `#F5DC8B` multi-layer glow), expands a luminous radial gold aura from the clicked element's origin (`transform: scale(...)`, `opacity`), and glides the viewport smoothly into the next realm (`520ms var(--ease-in-out)`).
4. **Floating Island Zoom & Perpetual Drift:** Fine-pointer hover gently enlarges each island (`scale(1.075) translateY(-6px)`, `240ms var(--ease-out)`). Ambient cloud layers (`cloudDrift`, `7s`), floating islands (`islandFloat`, `5.6s` with unique per-island phase offsets), and flying skiffs (`飛舟`) run on compositor-only `transform: translate3d(...)` loops.
5. **Mind-Map 4-Directional Fan Layout & Tactile Feedback:** Adding a node via any cardinal `+` handle springs it outward from its parent anchor (`stiffness: 140, damping: 20`) while sibling nodes re-balance smoothly into an even angular fan. All toolbar buttons apply tactile press feedback (`scale(0.97)`, `150ms var(--ease-out)`).

### Performance & Reduced Motion Discipline
- **Compositor-Only Rule:** Animate exclusively `transform` and `opacity`. Never animate `top`, `left`, `width`, or `height`.
- **Grain Layer Isolation:** The SVG fractal noise rice-paper grain renders once on a fixed `pointer-events: none` pseudo-element.
- **Accessibility (`prefers-reduced-motion: reduce`):** Disables perpetual island bobbing, cloud drift, skiff translation, and hover lift transforms; preserves immediate state legibility via gentle `160ms` opacity crossfades.

---

## 7. Anti-Patterns (Banned)

Encode these strict prohibitions across all design prompts, Stitch mockups, and React implementations:

- **ZERO Text on Initial Landing Screen:** Never place titles, subtitles, app names, onboarding tooltips, or `"點擊展開"` hints on the initial un-opened Bamboo Scroll Desk.
- **No Emojis Anywhere:** Never use Unicode emojis in UI chrome, toolbars, buttons, tooltips, documentation examples, or mock data. Craft clean SVG ink/seal glyphs exclusively.
- **No Pure Black or Clinical White:** Never use `#000000` for text/backgrounds or stark `#FFFFFF` as the primary canvas background. Always anchor on `ink-deep` (`#1E1D1B`), `night-ink` (`#161614`), and `xuan-paper` (`#FAF6EE`).
- **No AI Purple / Neon Glows:** Strictly ban purple/indigo SaaS gradients, neon cyan drop shadows, and glowing primary buttons. Gold glow (`#F5DC8B`) is strictly reserved for the intentional golden portal bloom transition and subtle focus halos.
- **No Generic Fonts:** `Inter`, `Roboto`, `Arial`, `Times New Roman`, `Georgia`, and `Garamond` are banned. Enforce `kaiti`, `editorial`, `sans`, and `mono`.
- **No Generic 3-Column Card Grids or Fake Metrics:** Never fabricate KPI cards (`"99.98% Sync"`, `"12,480 Notes"`, `"SYSTEM // 2026"`), generic placeholder names (`"John Doe"`, `"Acme Study"`), or SaaS marketing buzzwords (`"Elevate"`, `"Seamless"`, `"Unleash"`, `"Next-Gen"`).
- **No Filler Chrome:** Never add `"Scroll to explore"`, `"Swipe down"`, bouncing chevron arrows, or circular loading spinners (use Xuan ink-wash shimmer skeletons).
- **No Overlapping Elements or `100vh` Bugs:** Never stack text on top of unrelated controls, never use `h-screen` / `100vh` (always `100dvh`), and never override the system pointer with laggy custom JS cursors.
