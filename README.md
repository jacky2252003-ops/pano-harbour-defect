# 澐璟執修 — 單位交接驗收、長週期訂料跟進及 Site Memo 系統

啟德 澐璟 (Pano Harbour) 全 30 戶（共 2,102 項初始紀錄）離線優先現場驗收、相片紅圈標記、長週期訂料／外牆吊船（BMU）排期追蹤及 Word (`.docx`) Site Memo / Excel (`.xlsx`) 自動生成獨立 PWA 應用程式。

## 專案結構（純前端零外部依賴 Static Assets）

- `wrangler.jsonc`：Cloudflare Workers Static Assets 自動發佈設定（對應 Worker：`winter-breeze-3580`，靜態目錄 `./web/`）
- `web/index.html`：主應用程式與 iOS Standalone PWA 介面
- `web/styles.css`：響應式與 iOS Safe-Area 樣式
- `web/app.js`：核心狀態管理（`IndexedDB` 相片庫 `PanoHarbourDefectDB` + `localStorage` 無損遷移機制 `DATA_SCHEMA_VERSION = 9`）、17 項判頭工種自動分類、長週期訂料及交期追蹤、觸控畫布標記
- `web/defects-data.js`：全 30 戶 v7 初始資料（2,102 項）及 v6→v7 序號無損映射表
- `web/docx-engine.js`：原生 OOXML Word (`.docx`) 判頭執修通知單生成器及多檔 `.zip` 打包／解析引擎
- `web/xlsx-engine.js`：原生雙工作表 Excel (`.xlsx`) 21 欄匯出及匯入引擎
- `web/manifest.json`、`web/sw.js`、`web/*icon*.png`：iPhone / iPad 主畫面全螢幕獨立離線 App 支援

## 開發及修改守則（供 Antigravity Remote Agent 參考）

1. **100% 保留用戶本機資料**：切勿更改 `web/app.js` 內的 `STORAGE_KEY` (`pano_harbour_defects_v6_data`)、`SETTINGS_KEY` (`pano_harbour_defects_v6_settings`) 及 `DB_NAME` (`PanoHarbourDefectDB`)，確保用戶手機及電腦已紀錄的驗收狀態、相片及訂貨資料無損保留。
2. **離線快取版本更新**：每次修改 `web/` 內任何檔案後，請同步遞增 `web/sw.js` 頂部的 `CACHE_NAME` 版本號，確保已安裝於 iPhone / iPad 主畫面的 App 在連線開啟時自動載入最新版本。
