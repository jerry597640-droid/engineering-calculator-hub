# 工程計算工具入口

圖示連結入口，收納 7 項工程計算工具。

- 點選圖示或名稱，在新分頁開啟原工具。
- 全部工具名稱、網址、分類與用途說明可編輯。
- 新增工具時可輸入新分類，保留擴充。
- 分類、搜尋、常用收藏及手機版面。
- JSON 匯入採合併，支援清單備份與裝置搬移。
- 可下載包含目前清單的離線入口頁；線上工具仍需網路。

個人清單存在目前網址的瀏覽器 localStorage，不會自動同步至 GitHub 或其他裝置。清除網站資料前請備份。

## GitHub Pages

以 main 分支、根目錄發布。無外部依賴或建置步驟。

## 識別圖示

深藍＋琥珀色計算器圖示；各工具使用向量線條圖示。

## 授權與交叉驗證原始碼

本儲存庫程式碼採 [GNU AGPL-3.0-only](LICENSE)，第三方素材各依其原有授權。詳見 [NOTICE](NOTICE)。

梁分析與邊坡穩定另提供獨立的繁中交叉驗證面板，使用 [tgsteep/blorp-engine 6c57643](https://github.com/tgsteep/blorp-engine/tree/6c57643)（Copyright © 2026 TOLYA）及本機繁中包裝層。可查閱[引擎原始碼與轉換說明](shared/blorp/README.md)、[梁面板](beam-analysis/blorp-check.js)及[邊坡面板](slope-stability/blorp-check.js)。離線使用面板時，請保留各工具的 `blorp-check.js` 和相對路徑 `../shared/blorp/`。
