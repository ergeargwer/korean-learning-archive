# PHASE DM Viewer Redesign Report — Archive Viewer Daily DM

日期：2026-12-18
Repository：ergeargwer/korean-learning-archive（main）
GitHub Pages：https://ergeargwer.github.io/korean-learning-archive/
實作 commit：`e838264c39aa617b36729db92b9d88ab58895d42`

## Audit findings（改版前）

- 現行 `docs/index.html`（6,434 bytes）為「課程列表優先」：搜尋＋年/月/主題/程度篩選＋課程卡，點入才看商品；無商品 DM 版面。
- 資料欄位實況（`lessons/2026/12/2026-12-17/lesson.json`，3 件商品 감귤／삼겹살／호빵）：
  - 商品：`id, korean, chinese, romanization, pronunciation, categoryKo/Zh, image, imageAlt, imageSource, sticker, unit, originalPrice, teachingPrice, description, related[], sentence{...}, audio`。**無 `promotion` 物件**（本次以條件式支援新增，未捏造資料）。
  - 課程：`lesson_id, lesson_date, title, theme/theme_zh, level, difficulty, price_notice, products, vocabulary_ids, vocabulary[13], conversations[1], grammar[3], pronunciation[10], quiz[4], source_metadata, content_hash`。
  - `price_notice` 明載教學示範價；`source_metadata.price_policy` 明載虛構教學價、無驗證促銷。
- `manifest.json` media 14 筆：3 張商品圖 `rights_status: unverified`、`publication_status: not_published_pending_rights_or_sync`；11 段音檔 `generated_for_this_app` 但同樣未發布。`assets/products/` 僅 `.gitkeep`，無本地圖片資產。
- `index.json` 1 課（sample-winter-01，2026-12-17），含 `lesson_url/markdown_url/manifest_url/keywords/product_count/vocabulary_count/content_hash`；`vocabulary/vocabulary-index.json` 13 字。
- 舊 viewer 未呈現 `grammar[]`、`pronunciation[]`、`quiz[]` 陣列；本次詳細頁補齊呈現，未移除任何既有欄位。
- repo 無既有測試；本機無瀏覽器（無 chromium/firefox/playwright），響應式與點擊互動無法以瀏覽器實測，相關 AC 標 NOT VERIFIED，不虛構截圖。

## Files modified

| 檔案 | 變更 |
|---|---|
| `docs/index.html` | 全面改版：product-first Daily DM（唯一實作檔） |
| `tests/viewer.test.mjs` | 新增：抽出 index.html 純函數區段，以真實封存資料跑 14 項測試 |
| `PHASE_DM_VIEWER_REDESIGN_REPORT.md` | 本報告 |

未修改：`index.json`、`lessons/**`（lesson.json/md、manifest.json）、`vocabulary/vocabulary-index.json`、`schemas/**`、README、`.env.example`、`.gitignore`、`assets/**`。未碰 Messenger 機制/憑證/排程，未碰韓文 app SQLite 與 Phase 2.3。

## Design and implementation summary

- **版面**：紅（#d92323）黃（#ffe45c/#f2c94c）白＋暖中性（#fffaf0）零售 DM 視覺；masthead 顯示品牌、口號、所選教材日期與主題；黑色價格誠信條明示「價格為教學示範價，非真實售價或促銷」。未使用 Emart 商標、logo、專有素材或其版式。
- **首頁 product-first**：預設載入最新一課（依 date 降冪），商品卡 grid 為主視覺；日期教材選擇器切換歷史課；下方保留歷史封存區（搜尋＋年/月/主題/程度篩選＋課程卡，點選載入該課 DM）。支援深連結 `#YYYY-MM-DD` 與 `#YYYY-MM-DD/product-id`。
- **商品卡**（由 lesson JSON 動態產生，無硬編碼商品）：媒體區（圖片或權利安全 placeholder）、韓文名、繁中名、單位、大字價格＋價格標籤、非促銷貼紙（如 겨울 제철!）。主卡不顯示羅馬拼音、文法、單字表、長描述、學習筆記（測試驗證）。卡片為 `<button>`，鍵盤可操作、`:focus-visible` 可見。
- **價格誠信**：`teachingPrice` 一律標「教學示範價」；虛構 `originalPrice` 在卡片與詳細頁皆不呈現、不計算折扣 %、不用特價/SALE/限時優惠/折扣字樣；含促銷宣稱的 sticker 在無驗證促銷時被抑制。未來 `promotion` 物件（status/currency/originalPrice/salePrice/sourceUrl/verifiedAt/validFrom/validUntil/store/scope）僅在 `status==="verified"`＋https 來源＋查證時間有效＋效期內＋`0 < salePrice < originalPrice` 全數通過時才顯示「驗證促銷」badge 與促銷價，詳細頁附來源/效期/查證時間；缺失或無效一律不顯示。未捏造任何促銷資料。
- **圖片權利**：僅當 manifest 對該本地資產同時確認 `rights_status` 為核准值（approved/licensed/owned/public_domain/cc0/generated_for_this_app）且 `publication_status==="published"` 才渲染 `<img>`；`unverified` 或未發布一律 placeholder（韓文大字＋分類＋「圖片待授權」＋alt 語意）。外部 `imageSource` 永不用作公開圖片，僅於詳細頁作來源歸屬連結（`rel="noopener noreferrer"`），並明示權利狀態。未更改任何 rights status。圖片載入失敗（onerror）與 manifest 缺失皆 fallback placeholder；JSON 載入失敗顯示錯誤訊息不白屏。
- **詳細頁**：商品完整學習內容（羅馬拼音、發音、分類、描述、相關單字、實用句＋文法＋情境、價格說明、圖片權利與歸屬、音檔待同步註記）＋課程層級會話、單字表（含例句/文法筆記）、文法、發音筆記、測驗、封存檔案連結（lesson.json/md/manifest.json）與 content_hash。
- **無障礙/安全**：semantic HTML（header/main/section/article/footer）、alt/aria-label、鍵盤操作、focus 可見、所有動態文字 escape（測試含 XSS 案例）、外部連結 rel 安全屬性、純靜態無後端。

## Responsive（CSS 證據，非瀏覽器實測）

- Grid：預設 2 欄 `repeat(2,minmax(0,1fr))`；≤359px 降 1 欄；≥640px 3 欄；≥1024px 4 欄。媒體區 `aspect-ratio:4/3`，卡片 flex 等高、價格 `clamp()` 可讀。
- 寬度推算（main padding 16px×2）：390px → 2 欄各約 173px；768px → 3 欄各約 234px；1440px → container 上限 1200px，4 欄各約 280px。`minmax(0,1fr)`＋`min-width:0` 防溢出。
- 本機無瀏覽器，未取得 390/768/1440 截圖或實際 overflow 量測；AC-03、AC-11 標 NOT VERIFIED。

## Data compatibility verification

改版前後 SHA-256 完全一致（audit 時與 commit 前各算一次）：

| 檔案 | SHA-256 |
|---|---|
| index.json | 915a88d117ede2dceb2457504c84dbd18f6fbaf1261a8451d0ebee6401099b9a |
| lessons/2026/12/2026-12-17/lesson.json | 5b0630049faf4910d0316faad7a36ff307c2eeeaa61c06f9d817078ab5dce0a8 |
| lessons/2026/12/2026-12-17/lesson.md | faec99fff7ab9cba29f6a75ce29bcd40305e974bfff0cf54f8403ff5e6521b4f |
| lessons/2026/12/2026-12-17/manifest.json | ec56c2d8b61668c013307373ab0394991c0bec969c1581aa5f11af877924d242 |
| vocabulary/vocabulary-index.json | 33fdbee13f6120b380f01952e56bc5d8721e45e3000c8e19107547677e4220bc |
| schemas/*.json（3 份） | 未變（51d2cd6f…／95be45c4…／53526e39…） |

content_hash 三處（index/lesson/manifest）一致：`602e6a0aa89fbd6c1e602ec3b8c7d533d5e0a7b1e05670d02e92585108733b5e`，部署後以 raw URL 讀回確認。`git diff` 僅 `docs/index.html`（＋新增 tests 與本報告）。

## Test results

`node --test tests/viewer.test.mjs`（Node v24.22.1）：**14/14 PASS**。測試抽出 `docs/index.html` 中 `/*PURE-START*/…/*PURE-END*/` 純函數區段，以真實 lesson/manifest/index 資料驗證：

1. 封存 JSON 解析與 content hash 一致
2. 商品卡由 lesson JSON 動態產生（3 件全數）
3. 教學價標示、originalPrice 不外洩、無促銷字樣/折扣 %、主卡無羅馬拼音/描述
4. unverified 圖片不嵌入、placeholder＋alt 呈現、來源 URL 不出現在卡片
5. manifest 缺失/無對應條目 fallback placeholder、圖片失敗 placeholder
6. 僅 manifest 確認 published＋核准權利才渲染圖片（licensed+published 渲染；未發布或 unverified 不渲染）
7. 驗證促銷（效期內）顯示 badge 與促銷價
8. 無效促銷 12 種案例（未驗證/無來源/http/查證時間無效/過期/未生效/無降價/負價/無幣別/缺失）皆不顯示 badge、回到教學示範價
9. 促銷宣稱 sticker 抑制；一般貼紙保留
10. 商品詳細保留全部學習欄位與來源歸屬、rel 安全屬性、不嵌入 unverified 圖
11. 課程層級會話/單字/文法/發音/測驗/封存連結/content_hash 保留
12. 搜尋與年/月/主題/程度篩選、最新課排序、歷史導覽資料邏輯
13. 動態文字 escape（XSS 案例）
14. 響應式 breakpoint 與 aspect-ratio、focus-visible 存在於 shipped CSS

部署驗證：`gh api .../pages/builds/latest` status `built`、commit `e838264…`；`curl https://ergeargwer.github.io/korean-learning-archive/` HTTP 200（26,904 bytes），含「教學示範價」「圖片待授權」標記，**不含**三個 unverified 圖片來源 URL（img.fril.jp／tastekoreanfood.com／beyondkimchee.com）。

未執行：瀏覽器互動測試（點擊、鍵盤、搜尋輸入）、390/768/1440 截圖與 overflow 量測——本機無瀏覽器，標 NOT VERIFIED。

## Acceptance Criteria

| AC | 狀態 | 證據 |
|---|---|---|
| AC-01 首頁 product-first DM | NOT VERIFIED | 部署頁 HTTP 200 含 DM grid 與標記、卡片渲染邏輯測試通過；無瀏覽器實際渲染證據 |
| AC-02 卡片由 lesson JSON 產生 | PASS | 測試 2（3 件商品全由真實 JSON 產生，無硬編碼） |
| AC-03 響應式適應三寬度 | NOT VERIFIED | CSS breakpoint 測試 14＋寬度推算；無瀏覽器實測/截圖 |
| AC-04 點商品開完整學習詳細 | NOT VERIFIED | 詳細渲染測試 10/11 通過、click handler 與深連結已實作；無瀏覽器點擊證據 |
| AC-05 搜尋與篩選保留 | PASS | 測試 12（搜尋/年/月/主題/程度/排序，以真實 index 驗證搜尋） |
| AC-06 教學價標示、不作真實促銷 | PASS | 測試 3/7/8/9；部署頁含「教學示範價」標記 |
| AC-07 unverified 圖片不公開嵌入 | PASS | 測試 4/6；部署 HTML grep 無三個來源 URL |
| AC-08 缺圖/缺促銷欄位不壞版 | PASS | 測試 5/8（manifest 缺失、圖片失敗、促銷缺失皆 fallback） |
| AC-09 lesson JSON/hash/快照不變 | PASS | SHA-256 前後一致表；content_hash 讀回一致；git diff 僅 viewer |
| AC-10 Messenger 機制未碰 | PASS | 本次 commit 僅 docs/index.html＋tests；未接觸 Messenger 憑證/設定/排程 |
| AC-11 三寬度無水平溢出 | NOT VERIFIED | `minmax(0,1fr)` 設計＋推算；無瀏覽器量測 |
| AC-12 Pages 部署成功並驗證 | PASS | build `built`（commit e838264）、curl HTTP 200＋關鍵標記 |

## Remaining risks / NOT VERIFIED

- 瀏覽器實測（渲染、點擊、鍵盤、390/768/1440 截圖與 overflow）待有瀏覽器環境時補做；AC-01/03/04/11 屆時再升級。
- 商品圖片權利仍 unverified、音檔未同步公開封存——維持 placeholder 與待同步註記，未擅自變更。
- 未來 verified promotion 需教材端提供完整 promotion 物件；viewer 端驗證已就緒，無資料時不顯示 badge。

完成後停止，不自動進入下一 phase。
