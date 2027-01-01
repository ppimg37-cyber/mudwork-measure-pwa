# 泥作丈量及數量計算小工具 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建立一套專為台灣工地現場設計的離線優先手機 PWA，支援「案場 → 空間 → 尺寸與洞口扣減」量一次多工項共用（砌磚、粉刷打底／粉光、貼磁磚、地坪墊高／澆置、防水塗佈），即時產生透明計算式、全案場合併進位叫料總表，以及 LINE 複製、Excel CSV、A4 PDF 列印與 JSON 備份。

**Architecture:** 採三層解耦設計：`src/domain/` 為零 React/DOM 依賴的純 TypeScript 計算、彙總與匯出引擎（由 Vitest 完整覆蓋）；`src/storage/` 封裝 IndexedDB（`idb`）與 `localStorage` 自動降級持久化；`src/ui/` 實作單手高對比手機優先介面、底部三頁籤導覽與 A4 `@media print` 計算書視圖，並由 `vite-plugin-pwa` 預快取所有靜態資源達成 100% 離線運作。

**Tech Stack:** Node 20+ (本機 v26.13)、Vite 6+、React 19、TypeScript 5 (strict)、Vitest、vite-plugin-pwa (Workbox)、idb、GitHub Pages (免費靜態託管)。

**Spec:** [2027-01-01-mudwork-measure-design.md](../specs/2027-01-01-mudwork-measure-design.md)

## Global Constraints

- 專案本機路徑：`~/Dev_Projects/工具-20270101-泥作丈量計算`；乾淨備份路徑：`Projects_Backup/開發區/工具-20270101-泥作丈量計算`（排除 `.git`/`node_modules`/`dist`/`.env`）。
- 零額外現金花費：僅用免費靜態託管（預設 GitHub Pages），零外部 CDN 字體或腳本，確保飛航模式 100% 離線可開。
- 介面與文件語言：繁體中文、白話精簡；程式碼註解、變數命名與 Git commit message 使用精簡英文。
- 內部儲存單位：所有幾何長度統一以公尺（`m`）儲存；UI 預設以公分（`cm`）顯示輸入並可切 `m`；坪數常數固定為 `PING_PER_SQM = 0.3025`。
- 第一版不包含單價／報價金額、拍照畫圖標註、雲端帳號同步、地坪洞口扣減。
- 全域參數採建立時快照（snapshot-on-create），修改全域預設不可回溯改動已建立之案場與工項。
- 手機現場 UX 地板：正文 ≥ 16px、關鍵數量 ≥ 20px 粗體、主要互動按鈕高度 ≥ 48px、數字輸入強制 `inputMode="decimal"`、變更 debounce ≤ 300ms 自動離線儲存。
- 專案內須同步建立並維護 `docs/GLOSSARY.md` 與 `docs/DECISIONS.md`（嚴禁含敏感路徑、金鑰或個資）。

## Review Focus

1. **空值／0／負數／NaN 防呆（Task 2, Task 3）**：使用者在手機刪除輸入框文字（暫時為 `""` 或 `0`）或誤輸負數（如磁磚寬 `0`、厚度 `-2`、覆蓋率 `0`）時，計算引擎不得拋錯或產生 `NaN` / `Infinity`，須安全歸零並回傳可讀提示。
2. **極端幾何重疊（Task 2）**：洞口 `sillHeight` 高於牆高或翻起高度（例如半牆 120cm 上有離地 150cm 窗戶），或洞口高度大於牆高時，重疊扣減必須夾限於 `[0, effH]`，絕不可出現負扣減反增面積。
3. **CSV 跳脫與 Excel 公式防注入（Task 4）**：案場名、空間名或備註含逗號 `,`、雙引號 `"`、換行 `\n` 或以 `=`, `+`, `-`, `@` 開頭時，CSV 必須輸出 UTF-8 BOM、正確雙引號跳脫並前置防注入字元，避免 Excel 跑欄或誤執行公式。
4. **儲存層降級與損毀 JSON 防護（Task 5）**：當 IndexedDB 無法開啟（無痕模式／配額失敗）時須無縫降級至 `localStorage`；匯入損毀 JSON 或不支援的 `schemaVersion` 時須拒絕匯入並回傳繁中錯誤，不得覆蓋或毀損現有資料。
5. **跨空間磁磚每箱片數混合與衝突（Task 4）**：同型號磁磚（磚種＋規格＋品名相同）若空間 A 填 `8 片/箱`、空間 B 留空 → 自動沿用 `8` 合併進位；若空間 A 填 `8`、空間 B 填 `6` → 總表必須分列並帶衝突警示旗標，絕不混算。

---

## File Structure Overview

```text
~/Dev_Projects/工具-20270101-泥作丈量計算/
├── docs/
│   ├── superpowers/specs/2027-01-01-mudwork-measure-design.md
│   ├── superpowers/plans/2027-01-01-mudwork-measure-plan.md
│   ├── GLOSSARY.md
│   └── DECISIONS.md
├── public/
│   └── icons/ (icon-192.svg, icon-512.svg, apple-touch-icon.png)
├── .github/workflows/deploy.yml
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── domain/
│   │   ├── types.ts
│   │   ├── presets.ts
│   │   ├── geometry.ts
│   │   ├── aggregator.ts
│   │   ├── exporters.ts
│   │   └── calculators/
│   │       ├── brick.ts
│   │       ├── plaster.ts
│   │       ├── tile.ts
│   │       ├── concrete.ts
│   │       ├── waterproof.ts
│   │       └── index.ts
│   ├── storage/
│   │   └── repository.ts
│   ├── state/
│   │   └── AppContext.tsx
│   └── ui/
│       ├── styles/ (tokens.css, global.css, print.css)
│       ├── components/ (BottomNav.tsx, NumericInput.tsx, QuickChips.tsx, ConfirmDialog.tsx)
│       ├── pages/
│       │   ├── ProjectsPage.tsx
│       │   ├── ProjectDetailPage.tsx
│       │   ├── QuickCalcPage.tsx
│       │   └── PresetsPage.tsx
│       └── sections/
│           ├── RoomEditorSection.tsx
│           ├── WorkItemCard.tsx
│           ├── WorkItemParamsForm.tsx
│           ├── SummaryTab.tsx
│           ├── ExportTab.tsx
│           └── PrintSheet.tsx
└── tests/
    ├── domain/
    │   ├── presets.test.ts
    │   ├── geometry.test.ts
    │   ├── calculators.test.ts
    │   ├── aggregator.test.ts
    │   └── exporters.test.ts
    └── storage/
        └── repository.test.ts
```

---

### Task 1: 專案初始化、PWA 離線骨架、領域文件與核心型別常數

**Files:**
- Create: `~/Dev_Projects/工具-20270101-泥作丈量計算/package.json`
- Create: `tsconfig.json`, `vite.config.ts`, `index.html`, `public/icons/icon.svg`
- Create: `docs/superpowers/specs/2027-01-01-mudwork-measure-design.md`, `docs/superpowers/plans/2027-01-01-mudwork-measure-plan.md`, `docs/GLOSSARY.md`, `docs/DECISIONS.md`
- Create: `src/domain/types.ts`, `src/domain/presets.ts`
- Test: `tests/domain/presets.test.ts`

**Interfaces:**
- Consumes: 無（起始任務）
- Produces:
  - `src/domain/types.ts`: `Unit`, `WallSurface`, `FloorSurface`, `Opening`, `OpeningType`, `WorkItemType`, `BrickParams`, `PlasterParams`, `TileParams`, `ConcreteParams`, `WaterproofParams`, `WorkItem`, `Room`, `Project`, `GlobalPresets`, `MaterialLine`, `WorkItemCalcResult`, `AggregatedMaterial`, `ProjectSummary`, `BackupPayload`
  - `src/domain/presets.ts`: `PING_PER_SQM`, `DEFAULT_GLOBAL_PRESETS`, `isLargeTileForWaste(wCm: number, hCm: number): boolean`, `isLargeTileForAdhesive(wCm: number, hCm: number): boolean`, `createDefaultWorkItemParams(type: WorkItemType, presets: GlobalPresets): WorkItem['params']`

- [ ] **Step 1: 建立本機專案目錄、初始化 Git 與 Vite + React + TypeScript + Vitest + PWA 骨架**

  在 `~/Dev_Projects/工具-20270101-泥作丈量計算` 執行 `git init`，設定 `package.json` scripts（`dev`、`build`、`preview`、`test`、`typecheck`），安裝 `react`、`react-dom`、`idb` 與 devDependencies（`vite`、`@vitejs/plugin-react`、`vite-plugin-pwa`、`typescript`、`@types/react`、`@types/react-dom`、`vitest`）。
  設定 `vite.config.ts`：`base: process.env.VITE_BASE_PATH || './'`，`VitePWA({ registerType: 'autoUpdate', workbox: { globPatterns: ['**/*.{js,css,html,ico,png,svg}'] }, manifest: { name: '泥作丈量計算', short_name: '泥作丈量', display: 'standalone', lang: 'zh-Hant', theme_color: '#1e3a5f', background_color: '#f7f5f0' } })`。
  將設計文件與計畫複製進 `docs/superpowers/`，並依 `pm-clarify` 格式建立 `docs/GLOSSARY.md`（收錄 1/2B、1B、坪換算、合併進位、翻起高度、離地高度、淨面積、參數快照）與 `docs/DECISIONS.md`（ADR-001 選型離線 PWA、ADR-002 合併進位規則、ADR-003 第一版不含單價與地坪洞口、ADR-004 建立時參數快照原則）。

- [ ] **Step 2: 撰寫預設參數與大磚門檻測試（TDD Red）**

  在 `tests/domain/presets.test.ts` 寫入：
  ```ts
  import { describe, it, expect } from 'vitest';
  import {
    PING_PER_SQM,
    DEFAULT_GLOBAL_PRESETS,
    isLargeTileForWaste,
    isLargeTileForAdhesive,
    createDefaultWorkItemParams,
  } from '../../src/domain/presets';

  describe('presets & tile size thresholds', () => {
    it('defines exact Taiwan ping conversion constant', () => {
      expect(PING_PER_SQM).toBeCloseTo(0.3025, 6);
    });

    it('treats 30x60 and 15x90 as standard for waste (5%) but large for adhesive (3.0 m2/bag)', () => {
      expect(isLargeTileForWaste(30, 60)).toBe(false);
      expect(isLargeTileForAdhesive(30, 60)).toBe(true);
      expect(isLargeTileForWaste(15, 90)).toBe(false);
      expect(isLargeTileForAdhesive(15, 90)).toBe(true);
    });

    it('treats 60x60 and 60x120 as large for both waste (8%) and adhesive (3.0 m2/bag)', () => {
      expect(isLargeTileForWaste(60, 60)).toBe(true);
      expect(isLargeTileForAdhesive(60, 60)).toBe(true);
      expect(isLargeTileForWaste(60, 120)).toBe(true);
      expect(isLargeTileForAdhesive(60, 120)).toBe(true);
    });

    it('treats 30x30 as standard for both', () => {
      expect(isLargeTileForWaste(30, 30)).toBe(false);
      expect(isLargeTileForAdhesive(30, 30)).toBe(false);
    });

    it('returns deep-copied snapshot params unaffected by mutating global presets', () => {
      const presets = structuredClone(DEFAULT_GLOBAL_PRESETS);
      const brickParams = createDefaultWorkItemParams('brick', presets);
      presets.brick.halfBrickPerSqm = 999;
      expect(brickParams.type === 'brick' && brickParams.bricksPerSqm).toBe(68);
    });
  });
  ```

- [ ] **Step 3: 執行測試確認失敗**

  Run: `npx vitest run tests/domain/presets.test.ts`
  Expected: FAIL (`Cannot find module '../../src/domain/presets'`).

- [ ] **Step 4: 實作 `src/domain/types.ts` 與 `src/domain/presets.ts`**

  依規格第 5 節鎖定所有型別與台灣工地預設值：
  - `brick`: `halfBrickPerSqm: 68`, `halfBrickMortarPerSqm: 0.025`, `halfBrickBagPerSqm: 1.6`, `fullBrickPerSqm: 136`, `fullBrickMortarPerSqm: 0.055`, `fullBrickBagPerSqm: 3.2`, `lightBrickPerSqm: 8.33`, `lightBrickAdhesivePerSqm: 0.25`, `wasteRate: 0.05`.
  - `plaster`: `wallThicknessCm: 1.5`, `floorThicknessCm: 3.0`, `wasteRate: 0.05`, `mixRatios: { '1:2': { cementBags: 12.5, sandM3: 0.95 }, '1:3': { cementBags: 10.0, sandM3: 1.05 }, '1:4': { cementBags: 8.0, sandM3: 1.10 } }`, `bagKgPerSqmPerCm: 18`, `bagWeightKg: 25`, `sandBagsPerM3: 35`.
  - `tile`: `standardWasteRate: 0.05`, `largeWasteRate: 0.08`, `staggerWasteRate: 0.10`, `diagonalWasteRate: 0.15`, `adhesiveStandardCoverage: 4.0`, `adhesiveLargeCoverage: 3.0`, `adhesiveWasteRate: 0.05`, `groutCoverage: 10.0`.
  - `concrete`: `defaultThicknessCm: 5`, `wasteRate: 0.05`, `readyMixStepM3: 0.5`, `mix124: { cementBags: 6.5, sandM3: 0.45, gravelM3: 0.90 }`.
  - `waterproof`: `defaultRiseHeightCm: 180`, `defaultCoats: 2`, `coveragePerBucketPerCoat: 15`, `wasteRate: 0.05`, `meshRollSqm: 50`, `meshWasteRate: 0.05`, `tapeRollM: 50`, `tapeWasteRate: 0.05`.
  - `isLargeTileForWaste(w, h)`: `w >= 60 && h >= 60`; `isLargeTileForAdhesive(w, h)`: `w >= 60 || h >= 60`.

- [ ] **Step 5: 執行測試、型別檢查與建置驗證**

  Run: `npx vitest run tests/domain/presets.test.ts && npm run typecheck`
  Expected: 全部 PASS，0 TS errors。

- [ ] **Step 6: Commit**

  ```bash
  git add .
  git commit -m "chore: initialize offline PWA scaffold, docs, and domain types/presets"
  ```

---

### Task 2: 幾何面積與洞口扣減引擎（含局部選牆防呆與防水翻高重疊）

**Files:**
- Create: `src/domain/geometry.ts`
- Test: `tests/domain/geometry.test.ts`

**Interfaces:**
- Consumes: `WallSurface`, `FloorSurface`, `Opening`, `Unit` from `src/domain/types.ts`; `PING_PER_SQM` from `src/domain/presets.ts`
- Produces:
  - `safePositive(n: number): number`
  - `toPing(sqm: number): number`
  - `formatLength(meters: number, unit: Unit): string`
  - `computeWallGeometry(walls: WallSurface[], openings: Opening[], selectedWallIds: string[] | 'all', unit: Unit): SurfaceGeometryResult`
  - `computeFloorGeometry(floors: FloorSurface[], selectedFloorIds: string[] | 'all', unit: Unit): SurfaceGeometryResult`
  - `computeWaterproofWallRiseGeometry(walls: WallSurface[], openings: Opening[], selectedWallIds: string[] | 'all', riseHeightM: number | 'full', unit: Unit): WaterproofWallGeometryResult`

- [ ] **Step 1: 撰寫幾何、局部選牆、防水重疊與極端輸入測試（TDD Red）**

  在 `tests/domain/geometry.test.ts` 涵蓋：
  - 主浴 4 面牆 `(240×260, 180×260, 240×260, 180×260)` 扣門 `85×210`、窗 `60×90` → `grossArea = 21.84`, `deductionArea = 2.325`, `netArea = 19.515`, `netPing ≈ 5.90`，`formulaText` 包含尺寸與扣減描述。
  - **局部選牆防呆**：選取 4 面牆中的 1 面時，只扣綁定該 `wallId` 的洞口，不扣 `'all_walls'` 洞口，且回傳 `unassignedOpeningsWarningCount: 1`。
  - **超扣防呆**：洞口總面積大於牆面積 → `netArea = 0`、`deductionExceedsGross = true`。
  - **防水翻高重疊**：
    - `riseHeightM = 0.3`（30cm）：門（`sillHeight = 0`, `h = 2.1`）重疊 `0.3m`，扣 `0.85 × 0.3 = 0.255 m²`；窗（`sillHeight = 0.9`, `h = 0.9`）重疊 `0`，不扣。
    - `riseHeightM = 1.8`（180cm）：門扣 `0.85 × 1.8 = 1.53 m²`；窗重疊 `min(1.8, 1.8) - 0.9 = 0.9m`，扣 `0.6 × 0.9 = 0.54 m²`。
    - `riseHeightM = 'full'` 且洞口為 `'all_walls'` → 直接全額扣除 `width × height × count`。
    - **Review Focus #2（極端幾何）**：半牆 `1.2m` 上綁定 `sillHeight = 1.5m` 的洞口 → 重疊高度夾為 `0`，不產生負扣減；洞口 `h = 3.0m` 大於牆高 `2.4m` → 重疊夾為 `2.4m`。
    - **Review Focus #1（空值/負數/NaN）**：輸入 `NaN`、`-1`、`0` 長寬高 → 視為 `0`，不產出 `NaN`。

- [ ] **Step 2: 執行測試確認失敗**

  Run: `npx vitest run tests/domain/geometry.test.ts`
  Expected: FAIL (`Cannot find module '../../src/domain/geometry'`).

- [ ] **Step 3: 實作 `src/domain/geometry.ts`**

  實作上述 6 個純函式，輸出清楚的中文 `formulaText`（例如 `牆面 (240×260 + 180×260) - 扣門 (85×210) = ...`），並於防水牆面計算中額外回傳 `selectedWallTotalLengthM` 供牆地角加強帶使用。

- [ ] **Step 4: 執行測試確認通過**

  Run: `npx vitest run tests/domain/geometry.test.ts`
  Expected: 全部 PASS。

- [ ] **Step 5: Commit**

  ```bash
  git add src/domain/geometry.ts tests/domain/geometry.test.ts
  git commit -m "feat(domain): add wall/floor geometry and waterproof overlap calculators"
  ```

---

### Task 3: 五大泥作工項計算引擎（TDD）

**Files:**
- Create: `src/domain/calculators/brick.ts`
- Create: `src/domain/calculators/plaster.ts`
- Create: `src/domain/calculators/tile.ts`
- Create: `src/domain/calculators/concrete.ts`
- Create: `src/domain/calculators/waterproof.ts`
- Create: `src/domain/calculators/index.ts`
- Test: `tests/domain/calculators.test.ts`

**Interfaces:**
- Consumes: `src/domain/types.ts`, `src/domain/presets.ts`, `src/domain/geometry.ts`
- Produces:
  - `calculateBrick(room: Room, item: Extract<WorkItem, { type: 'brick' }>, unit: Unit): WorkItemCalcResult`
  - `calculatePlaster(room: Room, item: Extract<WorkItem, { type: 'plaster' }>, unit: Unit): WorkItemCalcResult`
  - `calculateTile(room: Room, item: Extract<WorkItem, { type: 'tile' }>, unit: Unit): WorkItemCalcResult`
  - `calculateConcrete(room: Room, item: Extract<WorkItem, { type: 'concrete' }>, unit: Unit): WorkItemCalcResult`
  - `calculateWaterproof(room: Room, item: Extract<WorkItem, { type: 'waterproof' }>, unit: Unit): WorkItemCalcResult`
  - `calculateWorkItem(room: Room, item: WorkItem, unit: Unit): WorkItemCalcResult`

- [ ] **Step 1: 撰寫五大工項完整計算測試（TDD Red）**

  在 `tests/domain/calculators.test.ts` 寫入精確數值斷言：
  1. **砌磚**：10 m² 紅磚 1/2B（68 塊/m²、5% 損耗、自拌 1:3）→ 紅磚 `rawQty = 714`（714 塊）、砂漿體積 `0.2625 m³` → 水泥 `rawQty = 2.625`（3 包）、河砂 `rawQty = 0.275625`（0.3 m³）；切換袋裝砌磚砂漿（1.6 包/m²）→ `rawQty = 16.8`（17 包）；白磚 60×20（8.33 塊/m²）→ 專用黏著劑。
  2. **粉刷打底／粉光**：10 m² 雙面粉刷（`doubleSided: true` → 20 m²）、厚 1.5cm、5% 損耗、自拌 1:3 → 砂漿體積 `0.315 m³`、水泥 `3.15` 包、河砂 `0.33075 m³`（備註含約 12 袋砂）；切換袋裝打底砂漿（18 kg/m²/cm, 25kg/包）→ `20 × 1.5 × 18 × 1.05 / 25 = 22.68`（23 包）。
  3. **貼磁磚（驗算規格 7.1 範例）**：
     - 壁磚 `30×60`、淨面積 `19.515 m²`、正貼 `5%`、`piecesPerBox = 8`、益膠泥（任一邊 ≥ 60cm → `3.0 m²/包`）→ 片數 `rawQty ≈ 113.8375`（114 片 / 15 箱）、益膠泥 `rawQty = 19.515 × 1.05 / 3.0 = 6.83025`、填縫劑 `rawQty = 1.9515`。
     - 地磚 `30×30`、淨面積 `4.32 m²`、正貼 `5%`、益膠泥（`4.0 m²/包`）→ 片數 `rawQty = 50.4`（51 片）、益膠泥 `rawQty = 1.134`。
     - 磁磚邊長為 `0` 或負數（Review Focus #1）→ 不產出 `Infinity`/`NaN`，回傳 `0` 片與警告訊息。
  4. **地坪墊高／澆置**：地坪 `10 m²`、找坡最薄 `3cm` / 最厚 `7cm` → 平均厚 `5cm`、損耗 `5%` → `volume = 0.525 m³`；預拌混凝土 0.5 進位顯示 `1.0 m³`（0.1 進位顯示 `0.6 m³`）；切換自拌 1:2:4 → 水泥 `3.4125` 包、砂 `0.23625 m³`、碎石 `0.4725 m³`。
  5. **防水塗佈**：地坪 `4.32 m²` + 4 面牆總長 `8.4m`、翻高 `180cm`、扣門 `85×210`（sill 0）與窗 `60×90`（sill 90）、2 道、5% 損耗、15 m²/桶/道 → 牆翻起淨面積 `8.4×1.8 - 0.85×1.8 - 0.6×0.9 = 13.05 m²`、單道合計 `17.37 m²`、兩道合計 `34.74 m²`、防水材 `rawQty = 34.74 × 1.05 / 15 = 2.4318`（3 桶）；開啟「全區抗裂不織布（50 m²/捲, 5%）」→ `17.37 × 1.05 = 18.2385 m²`（1 捲）；開啟「牆地角加強帶（50 m/捲, 5%, 不扣門）」→ `8.4 × 1.05 = 8.82 m`（1 捲）。

- [ ] **Step 2: 執行測試確認失敗**

  Run: `npx vitest run tests/domain/calculators.test.ts`
  Expected: FAIL (`Cannot find module`).

- [ ] **Step 3: 實作 5 支獨立計算器模組與統一入口 `index.ts`**

  每個 `MaterialLine` 須帶明確 `aggregationKey`（一般建材為 `${category}|${name}|${spec}|${unit}`；磁磚統一以 `tile|${tilePlacement}|${tileWidthCm}x${tileHeightCm}|${tileModelName.trim()}` 並附帶 `tileMeta: { piecesPerBox?: number; wasteRate: number }` 供 Task 4 彙總器合併進位與衝突檢測）。

- [ ] **Step 4: 執行測試確認通過**

  Run: `npx vitest run tests/domain/calculators.test.ts`
  Expected: 全部 PASS。

- [ ] **Step 5: Commit**

  ```bash
  git add src/domain/calculators tests/domain/calculators.test.ts
  git commit -m "feat(domain): implement all 5 masonry work item calculators with unit tests"
  ```

---

### Task 4: 全案場合併進位彙總引擎與輸出格式化器（LINE / CSV / JSON）

**Files:**
- Create: `src/domain/aggregator.ts`
- Create: `src/domain/exporters.ts`
- Test: `tests/domain/aggregator.test.ts`
- Test: `tests/domain/exporters.test.ts`

**Interfaces:**
- Consumes: `src/domain/types.ts`, `src/domain/calculators/index.ts`
- Produces:
  - `summarizeProject(project: Project): ProjectSummary`（含每個空間計算結果 `roomResults` 與合併進位後的 `aggregatedMaterials: AggregatedMaterial[]`）
  - `formatLineMaterialSummary(project: Project, summary: ProjectSummary): string`
  - `formatLineDetailedReport(project: Project, summary: ProjectSummary): string`
  - `formatProjectCsv(project: Project, summary: ProjectSummary): string`（含 `\uFEFF` BOM）
  - `serializeBackup(projects: Project[], globalPresets: GlobalPresets): string`
  - `parseBackupJson(raw: string): { ok: true; payload: BackupPayload } | { ok: false; error: string }`

- [ ] **Step 1: 撰寫合併進位與三種輸出格式測試（TDD Red）**

  - `tests/domain/aggregator.test.ts`：
    - 兩間浴室各用益膠泥 `6.83` 與 `1.134` 包 → 合併 `7.964` → 進位 `8 包`（非 `7 + 2 = 9 包`），且 `sources` 列出兩空間來源明細。
    - 河砂總計 `1.82 m³` → 進位 `1.9 m³`；預拌混凝土 `1.15 m³` → 進位 `1.5 m³`。
    - **Review Focus #5（磁磚跨空間箱數合併與衝突）**：
      - 同款 `30×60 冠軍霧灰`：主浴 `50.4 片`（`8 片/箱`）+ 客浴 `40.2 片`（未填每箱片數）→ 合併 `90.6 → 91 片`，自動沿用 `8 片/箱` 輸出 `12 箱（共 91 片）` 且無衝突警示。
      - 同款 `30×60 冠軍霧灰`：主浴填 `8 片/箱`、客浴填 `6 片/箱` → 拆成 2 列各自進位，且兩列皆標記 `hasBoxConflict: true` 與繁中提示訊息。
  - `tests/domain/exporters.test.ts`：
    - LINE 叫料精簡版包含 `【泥作叫料清單】`、合併進位標註、磁磚箱數與片數格式。
    - LINE 丈量明細版包含各空間尺寸、扣減算式、淨面積 `m²` 與 `坪`。
    - **Review Focus #3（CSV BOM、跳脫與公式防注入）**：首字元為 `\uFEFF`；案場名 `=CMD("bad"), "林宅"\n3F` 必須正確雙引號包覆並加前置 `'` 防公式注入，且不折斷資料欄數。
    - **Review Focus #4（JSON 驗證）**：合法 JSON 通過；非法 JSON、缺少 `projects` 陣列或 `schemaVersion !== 1` 回傳 `{ ok: false, error: '...' }`。

- [ ] **Step 2: 執行測試確認失敗**

  Run: `npx vitest run tests/domain/aggregator.test.ts tests/domain/exporters.test.ts`
  Expected: FAIL。

- [ ] **Step 3: 實作 `src/domain/aggregator.ts` 與 `src/domain/exporters.ts`**

  依規格 5.4 與 7.1–7.4 實作合併進位、來源追溯、LINE 雙模板、UTF-8 BOM CSV（含明細段＋全案場彙總段）及 JSON 備份解析驗證。

- [ ] **Step 4: 執行測試確認通過**

  Run: `npx vitest run tests/domain/`
  Expected: 全部 domain 測試 PASS。

- [ ] **Step 5: Commit**

  ```bash
  git add src/domain/aggregator.ts src/domain/exporters.ts tests/domain/aggregator.test.ts tests/domain/exporters.test.ts
  git commit -m "feat(domain): add project material aggregator and LINE/CSV/JSON exporters"
  ```

---

### Task 5: 離線持久化層（IndexedDB + localStorage 降級）與狀態管理

**Files:**
- Create: `src/storage/repository.ts`
- Create: `src/state/AppContext.tsx`
- Test: `tests/storage/repository.test.ts`

**Interfaces:**
- Consumes: `Project`, `GlobalPresets`, `BackupPayload`, `WorkItem`, `Room` from `src/domain/types.ts`; `DEFAULT_GLOBAL_PRESETS`, `createDefaultWorkItemParams` from `src/domain/presets.ts`; `parseBackupJson` from `src/domain/exporters.ts`
- Produces:
  - `StorageAdapter` interface + `createRepository(options?: { forceFallback?: boolean }): AppRepository`（方法：`loadState()`, `saveProjects(projects)`, `saveGlobalPresets(presets)`, `requestPersistentStorage()`）
  - `mergeImportedProjects(existing: Project[], incoming: Project[], strategy: 'keep_both' | 'overwrite'): Project[]`
  - `AppProvider`, `useAppState()`（提供完整 CRUD、矩形房間 4 面牆快建 `createRectangularWalls(lenM, widM, heightM)`、`applyCurrentGlobalPresetsToWorkItem(projectId, roomId, workItemId)`、防抖自動存檔狀態 `saveStatus: 'saved' | 'saving' | 'fallback'`）

- [ ] **Step 1: 撰寫持久化降級與匯入合併測試（TDD Red）**

  在 `tests/storage/repository.test.ts` 涵蓋：
  - **Review Focus #4（IDB 失敗降級）**：模擬 `indexedDB` 不存在或開啟拋錯 → `createRepository()` 自動降級至 `localStorage` 並正常讀寫案場與全域預設，回報 `storageMode: 'localStorage'`。
  - `mergeImportedProjects` 策略：
    - `keep_both`：同 ID 案場產生新 ID 並附加 `（匯入副本）`，既有案場完好無損。
    - `overwrite`：同 ID 案場更新為匯入版，其餘既有案場保留。
  - `createRectangularWalls(2.4, 1.8, 2.6)` 生成 4 面牆（A/B/C/D 牆，長分別為 2.4、1.8、2.4、1.8，高皆 2.6）。

- [ ] **Step 2: 執行測試確認失敗**

  Run: `npx vitest run tests/storage/repository.test.ts`
  Expected: FAIL。

- [ ] **Step 3: 實作 `src/storage/repository.ts` 與 `src/state/AppContext.tsx`**

  使用 `idb` 建立資料庫 `mudwork-calc-db`（version 1，object stores: `meta`, `projects`），任何 IDB 異常自動回落至 `localStorage` key `mudwork_calc_fallback_v1`；`AppContext` 實作 ≤ 300ms debounce 自動存檔與建立時參數快照（修改 `globalPresets` 絕不動既有 `projects`）。

- [ ] **Step 4: 執行全部測試與型別檢查**

  Run: `npx vitest run && npm run typecheck`
  Expected: 全部 PASS。

- [ ] **Step 5: Commit**

  ```bash
  git add src/storage/repository.ts src/state/AppContext.tsx tests/storage/repository.test.ts
  git commit -m "feat(storage): add IndexedDB repository with localStorage fallback and app state"
  ```

---

### Task 6: 手機高對比設計系統、基礎元件、案場首頁與全域參數頁

**Files:**
- Create: `src/ui/styles/tokens.css`, `src/ui/styles/global.css`
- Create: `src/ui/components/BottomNav.tsx`, `src/ui/components/NumericInput.tsx`, `src/ui/components/QuickChips.tsx`, `src/ui/components/ConfirmDialog.tsx`
- Create: `src/ui/pages/ProjectsPage.tsx`, `src/ui/pages/PresetsPage.tsx`
- Modify: `src/App.tsx`, `src/main.tsx`, `index.html`

**Interfaces:**
- Consumes: `useAppState()` from `src/state/AppContext.tsx`; `summarizeProject`, `serializeBackup`, `parseBackupJson` from `src/domain/`
- Produces:
  - `NumericInput`（強制 `inputMode="decimal"`、≥48px 高度、支援 `cm`/`m` 雙向轉換顯示、失焦格式化）
  - `QuickChips`（大觸控快選晶片列）
  - `ConfirmDialog`（刪除確認與 JSON 匯入衝突策略選擇：`保留兩者` / `覆蓋更新`）
  - 底部三頁籤導覽骨架（`案場` / `快算` / `參數預設`）＋離線狀態徽章（「已離線儲存」）

- [ ] **Step 1: 實作高對比工地 CSS Token 與全域樣式**

  依規格第 6.3 節設計高對比日間配色（暖灰白底 `#f7f5f0`、深藍鋼主色 `#1e3a5f`、工程橘強調 `#d95d1e`、正文 `#1a1d21` ≥ 16px、數量結果 ≥ 20px 粗體、按鈕與輸入框 `min-height: 48px`）並支援 `@media (prefers-color-scheme: dark)` 自動深色模式；零外部字體請求。

- [ ] **Step 2: 實作通用手機輸入元件與確認對話框**

  實作 `NumericInput.tsx`、`QuickChips.tsx`、`ConfirmDialog.tsx`、`BottomNav.tsx`。

- [ ] **Step 3: 實作案場首頁（`ProjectsPage.tsx`）與全域參數頁（`PresetsPage.tsx`）**

  - `ProjectsPage`：案場卡片清單（顯示日期、空間數、一鍵快速複製 LINE 叫料、刪除二次確認）、浮動/置頂「＋新案場」大按鈕、右上角「備份／還原」抽屜（整機 JSON 匯出、JSON 檔案匯入與衝突策略選擇、定期備份提醒）。
  - `PresetsPage`：分區編輯 5 大工項台灣預設參數與預設輸入單位（`cm`/`m`），明確標示「修改僅套用於新建工項，不影響已儲存舊案場」，並提供「恢復台灣工地出廠預設」按鈕（附二次確認）。

- [ ] **Step 4: 接線 `App.tsx` 並執行建置與型別檢查**

  Run: `npm run typecheck && npm run build`
  Expected: 編譯通過無警告錯誤。

- [ ] **Step 5: Commit**

  ```bash
  git add src/ui/styles src/ui/components src/ui/pages/ProjectsPage.tsx src/ui/pages/PresetsPage.tsx src/App.tsx src/main.tsx index.html
  git commit -m "feat(ui): add high-contrast mobile UI foundation, projects list, and global presets page"
  ```

---

### Task 7: 案場空間丈量頁（量一次共用多工項）與獨立單筆快算頁

**Files:**
- Create: `src/ui/sections/RoomEditorSection.tsx`
- Create: `src/ui/sections/WorkItemCard.tsx`
- Create: `src/ui/sections/WorkItemParamsForm.tsx`
- Create: `src/ui/pages/ProjectDetailPage.tsx`
- Create: `src/ui/pages/QuickCalcPage.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `useAppState()`, `calculateWorkItem`, `computeWallGeometry`, `computeFloorGeometry`, `NumericInput`, `QuickChips`
- Produces:
  - 完整案場編輯頁骨架（3 分頁：`空間丈量` / `叫料總表` / `匯出分享`；`空間丈量` 分頁於本 Task 完整完成，其餘兩分頁留接點由 Task 8 填入）
  - 完整 `QuickCalcPage`（5 大工項單筆快算、快速扣洞口、一鍵複製結果、一鍵「存入某案場」將該快算轉為選定案場的新空間）

- [ ] **Step 1: 實作 `RoomEditorSection.tsx`（尺寸與洞口共用編輯區）**

  - 空間橫向分頁切換（如 `[主浴] [客浴] [陽台] [＋空間]`）＋空間備註欄。
  - 牆面區塊：提供「矩形房間快建（長×寬×高 → 生成 4 面牆）」與「＋新增單面牆」；牆高附快選晶片 `240 / 260 / 280 / 300 cm`。
  - 地坪區塊：支援新增多塊矩形地坪（標註「遇管道間／樓梯口可拆成多塊矩形相加」）。
  - 洞口扣減區塊：快選晶片 `門 85×210`（離地 `0`）、`門 90×210`（離地 `0`）、`窗 60×90`（離地 `90`）、`窗 120×120`（離地 `90`），可選歸屬特定牆面或「全牆通用（all_walls）」。
  - 即時顯示牆面與地坪總計（同時顯示 `m²` 與 `坪`）。

- [ ] **Step 2: 實作 `WorkItemCard.tsx` 與 `WorkItemParamsForm.tsx`**

  - 支援在單一空間內新增／刪除／展開 5 大工項，並動態反映上方共用尺寸變更。
  - 支援全部牆面／局部勾選特定牆面；遇 `unassignedOpeningsWarningCount > 0` 顯示黃色提醒與跳轉洞口區按鈕；遇 `deductionExceedsGross` 顯示醒目超扣警示。
  - 每個工項卡片預設顯示精簡摘要（淨面積 `m² / 坪`、主要叫料數），點擊展開完整計算式（`formulaText`）與該工項專屬參數表單（含大磚自動切換建議、找坡最薄＋最厚輸入、防水翻高快選 `0/30/180/全高` 與兩項獨立補強開關、以及「套用目前全域預設」按鈕）。

- [ ] **Step 3: 實作 `ProjectDetailPage.tsx` 與 `QuickCalcPage.tsx` 並接入 `App.tsx`**

  - `QuickCalcPage` 提供 5 大工項單筆快算（不需先建案場），即時出算式與叫料，附「複製文字」與「存入案場（選既有案場或建新案場）」。

- [ ] **Step 4: 執行測試、型別檢查與建置驗證**

  Run: `npx vitest run && npm run typecheck && npm run build`
  Expected: 全部 PASS。

- [ ] **Step 5: Commit**

  ```bash
  git add src/ui/sections/RoomEditorSection.tsx src/ui/sections/WorkItemCard.tsx src/ui/sections/WorkItemParamsForm.tsx src/ui/pages/ProjectDetailPage.tsx src/ui/pages/QuickCalcPage.tsx src/App.tsx
  git commit -m "feat(ui): implement shared-geometry room editor, 5 work item cards, and quick calc mode"
  ```

---

### Task 8: 叫料總表、匯出分享、A4 列印 PDF、部署腳本與全鏈路驗收

**Files:**
- Create: `src/ui/sections/SummaryTab.tsx`
- Create: `src/ui/sections/ExportTab.tsx`
- Create: `src/ui/sections/PrintSheet.tsx`
- Create: `src/ui/styles/print.css`
- Create: `.github/workflows/deploy.yml`
- Modify: `src/ui/pages/ProjectDetailPage.tsx`, `src/main.tsx`

**Interfaces:**
- Consumes: `summarizeProject`, `formatLineMaterialSummary`, `formatLineDetailedReport`, `formatProjectCsv`, `serializeBackup` from `src/domain/`
- Produces: 完整可部署、100% 離線可用的泥作丈量與數量計算 PWA

- [ ] **Step 1: 實作 `SummaryTab.tsx`（全案場叫料總表）**

  - 醒目標示「全案場合併進位計算（避免各空間重複進位超買）」。
  - 列出所有 `AggregatedMaterial`，每列點擊可展開來源空間與工項精確用量明細（可追溯性）。
  - 若 `hasBoxConflict === true`，該列顯示黃色衝突警告橫幅並標示衝突空間名稱。

- [ ] **Step 2: 實作 `ExportTab.tsx`、`PrintSheet.tsx` 與 `src/ui/styles/print.css`**

  - `ExportTab`：
    - LINE 文字預覽切換（「叫料精簡版」／「丈量明細版」）＋「一鍵複製（附 Toast 成功回饋，含 `navigator.clipboard` 與 fallback）」。
    - 「下載 Excel CSV」（Blob + UTF-8 BOM，檔名 `泥作丈量_<案場名>_<YYYYMMDD>.csv`）。
    - 「列印 / 另存 A4 PDF」（呼叫 `window.print()`）。
    - 「匯出此案場 JSON 備份」。
  - `PrintSheet` + `print.css`：平時 `display: none`，`@media print` 時隱藏所有 App 導覽與按鈕，呈現乾淨 A4 直式「泥作丈量與數量計算表」（表頭、各空間尺寸與洞口、各工項完整計算式、全案場合併叫料總表）。

- [ ] **Step 3: 新增免費 GitHub Pages 自動部署工作流（`.github/workflows/deploy.yml`）**

  設定 push 到 `main` 時自動以 `VITE_BASE_PATH="/${{ github.event.repository.name }}/"` 建置並部署至 GitHub Pages（零現金花費、自動 HTTPS 支援 PWA 安裝）。

- [ ] **Step 4: 全套自動化與 PWA 離線建置驗收**

  Run: `npx vitest run && npm run typecheck && npm run build`
  驗證項目：
  1. Vitest 全部測試 PASS（涵蓋 5 大工項、幾何防呆、合併進位、磁磚衝突、CSV BOM 防注入、JSON 驗證與儲存降級）。
  2. `dist/` 內確認產生 `sw.js`、`manifest.webmanifest` 且 HTML 無任何外部 CDN 請求。
  3. 啟動本機預覽伺服器驗證核心流程（新建案場 → 主浴矩形快建 → 加門窗 → 共用尺寸套用防水＋粉刷＋壁磚＋地磚 → 檢視叫料總表合併進位 → 測試 LINE 複製、CSV 匯出與列印視圖 → 驗證離線快取）。

- [ ] **Step 5: 收尾 Commit 與同步乾淨備份**

  ```bash
  git add .
  git commit -m "feat: add aggregated summary, LINE/CSV/PDF export, print layout, and GH Pages workflow"
  ```
  並依 Global Rule 同步乾淨備份（排除 `.git`/`node_modules`/`dist`/`.env`）至 `Projects_Backup/開發區/工具-20270101-泥作丈量計算`（若外接碟路徑可用）。

---

## Self-Review Checklist（撰寫後自查結果）

- **Spec 覆蓋度**：已逐節核對設計書 1–10 節，包含 5 大工項、單位切換與坪換算、局部選牆提示、防水翻高重疊與兩項獨立補強、磁磚大磚雙門檻與箱數合併衝突、建立時參數快照、全案場合併進位、單筆快算轉存案場、LINE 雙版／UTF-8 BOM CSV／A4 列印 PDF／JSON 備份還原、IndexedDB + localStorage 降級、`docs/GLOSSARY.md` 與 `docs/DECISIONS.md`，零缺漏。
- **介面一致性**：`PING_PER_SQM`、`isLargeTileForWaste`、`isLargeTileForAdhesive`、`computeWallGeometry`、`computeWaterproofWallRiseGeometry`、`calculateWorkItem`、`summarizeProject`、`parseBackupJson`、`mergeImportedProjects` 在各 Task 的 Consumes / Produces 名稱完全一致。
- **Review Focus 覆蓋度**：全部 5 項高風險情境皆已釘進對應 Task（Task 2, 3, 4, 5）的測試斷言。
