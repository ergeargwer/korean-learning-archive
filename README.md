# 오늘의 한국 마트 — Korean Learning Archive

韓國超市 DM 韓文學習教材的不可變歷史封存。每天逛一次韓國超市，每天學會一點真正用得到的韓文。

## 結構

- `index.json` — 歷史教材索引
- `lessons/YYYY/MM/YYYY-MM-DD/` — 每課 `lesson.json`（結構化教材）、`lesson.md`（人類閱讀版）、`manifest.json`（檔案與媒體 hash）
- `vocabulary/vocabulary-index.json` — 單字索引與課程關聯
- `schemas/` — JSON Schema
- `docs/` — Archive Viewer（GitHub Pages）
- `assets/` — 媒體資產（權利確認後同步）

## 規則

- 已發布教材不可覆蓋；相同內容重複發布回報既有版本，內容不同建立新版本。
- 價格皆為教學示範價，非真實促銷。
- 本 repo 不含使用者私人學習紀錄。
- 商品照片權利未驗證者不公開再散布，來源記錄於 manifest。
