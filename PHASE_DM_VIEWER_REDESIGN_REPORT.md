# PHASE DM Viewer Redesign Report — Dense Korean Supermarket DM Layout

日期：2026-12-18
Repository：ergeargwer/korean-learning-archive（main）
GitHub Pages：https://ergeargwer.github.io/korean-learning-archive/
實作 commit：`2708eda`（dense DM layout）；本報告 commit 見 git log（緊接其後）
前一版：`e838264` product-first DM（教學示範價標籤＋權利未驗證圖片 placeholder）——本版依用戶最新指示取代其價格標籤與圖片阻擋規則。

## Audit findings（本版改版前）

- 前一版 `docs/index.html`（462 行）：紅黃 masthead＋黑底價格誠信條、商品卡 2/3/4 欄、aspect-ratio 4/3、圓角 14px、卡距 12–16px、主卡含「教學示範價」標籤與「點開學韓文 →」CTA；3 張商品圖因 `rights_status: unverified` 全部以大字 placeholder 呈現。
- 資料實況（`lessons/2026/12/2026-12-17/lesson.json`，3 件商品）：
  - 감귤／柑橘，分類 과일·水果，sticker「겨울 제철!」，unit 3kg/박스，teachingPrice 7900；`imageSource` 為直連圖片檔（fril.jp jpg，2026-12-18 curl HEAD 回 200 image/jpeg）。
  - 삼겹살／五花肉，分類 정육·肉品，sticker「인기예요!」，unit 100g，teachingPrice 1790；`imageSource` 為網頁連結（tastekoreanfood.com），非圖片檔。
  - 호빵／蒸包子（紅豆包），分類 간식·點心，sticker「따뜻해요」，unit 1개，teachingPrice 1400；`imageSource` 為網頁連結（beyondkimchee.com），非圖片檔。
  - 無 `promotion` 物件；`originalPrice` 為教材對照數字，本版不呈現、不計算折扣、不捏造促銷宣稱。
- `manifest.json`：3 張商品圖 `rights_status: unverified`、`publication_status: not_published_pending_rights_or_sync`；`assets/products/` 僅 `.gitkeep`，本地圖片資產尚未同步進封存。原始 rights metadata 本版未修改。
- 本機無瀏覽器（無 chromium/firefox/playwright），390/768/1440px 實際渲染、溢出與點擊無法瀏覽器實測；以 node 純函數測試＋CSS breakpoint 檢查為證據，相關 AC 標 NOT VERIFIED，不虛構截圖。

## Files modified

| 檔案 | 變更 |
|---|---|
| `docs/index.html` | 高密度 DM 改版（唯一實作檔） |
| `tests/viewer.test.mjs` | 配合新規則重寫：無教學價標籤/CTA、圖片不阻擋、sticker、分類分組、密度 breakpoint（13 項） |
| `PHASE_DM_VIEWER_REDESIGN_REPORT.md` | 本報告（更新） |

未修改：`index.json`、`lessons/**`、`vocabulary/vocabulary-index.json`、`schemas/**`、README、`.env.example`、`.gitignore`、`assets/**`。未碰 Messenger 機制/憑證/排程，未碰韓文 app SQLite 與 Phase 2.3 複習紀錄。

## Design and implementation summary

- **高密度傳單版面**：外距 6px、卡距 6px、卡內距 5–8px、圓角 6px（非電商大圓角磚）；緊湊紅色 masthead（padding 7px、標題 clamp 23–34px、日期/主題右側）＋黑底黃字公告條（動態顯示所選課程日期·主題·程度）；分類色條、分隔與價格塊組織資訊。未使用 Emart 商標/logo/專有素材。
- **分類區**：`groupByCategory()` 依 lesson 既有 `categoryKo/categoryZh` 分組（과일·水果／정육·肉品／간식·點心），保留首次出現順序，緊湊色標題（綠/深紅/橘輪替）；同分類合併一區、無分類不建標題、永不產生空區。只用既有資料，未捏造數量/折扣/原價/促銷宣稱。
- **格線**：手機預設 2 欄（含小螢幕，不退 1 欄）、≥640px 3 欄、≥1024px 4 欄、≥1280px 5 欄；main 最大寬 1400px 善用桌機寬度；圖片 aspect-ratio 16/10（較前版 4/3 更矮，不主導卡高）、object-fit cover。
- **商品卡層級**：照片→韓文名→中文名→單位·分類→大紅價格（clamp 23–31px、900 字重）＋既有 sticker 黃底紅框爆裂標籤。主卡無羅馬拼音、文法、單字描述、學習說明、「點開學韓文」、「教學示範價」；整卡為原生 `<button>`，Enter/Space 可操作，無獨立 CTA，focus 可見。
- **價格**：`teachingPrice` 以粗略參考價直接顯示，無標籤、無 disclaimer banner、無價格誠信條；`originalPrice` 不呈現、不算折扣%。促銷宣稱型 sticker（特價/限時/折扣/% off）在無 verified promotion 時仍抑制，避免捏造宣稱；既有 sticker（겨울 제철!／인기예요!／따뜻해요）照原樣顯示。verified promotion 條件式支援保留（status/source/效期/價格全驗證才顯示 badge），未捏造資料。
- **圖片（私人學習用途）**：不因 `rights_status: unverified` 阻擋顯示。載入鏈：封存本地資產（`base + product.image`，媒體同步後即生效）→ `imageSource` 為直連圖片檔時作 fallback → 緊湊 placeholder（韓文大字＋分類 chip，無大空白區）。網頁型 `imageSource` 不作 `<img>` src，保留於詳細頁作來源歸屬連結並顯示原始 `rights_status`；metadata 未改。圖片失敗不破版（onerror 鏈）。
  - **實況限制**：本地資產尚未同步進封存，且 삼겹살／호빵 的來源是網頁而非圖片檔，因此目前實際能顯示照片的是 감귤（直連來源）；另兩件在媒體同步前顯示緊湊 placeholder。此為資料現況，非權利阻擋；未下載或再散布未授權圖片二進位。
- **保留功能**：歷史課程選擇器、搜尋與年/月/主題/程度篩選、深連結 `#日期/商品`、返回 DM、完整詳細（相關單字、實用句、文法、發音、會話、單字表、測驗、封存檔案連結與 content_hash）；詳細頁價格同樣無教學價標籤，`price_notice` 不再渲染為 disclaimer（原始資料未改）。動態文字 escape、外部連結 `rel="noopener noreferrer"`、JSON 載入失敗錯誤訊息、manifest 缺失不破版。

## Data compatibility verification

改版前後 SHA-256 一致（2026-12-18 實測）：

| 檔案 | SHA-256 |
|---|---|
| `index.json` | `915a88d117ede2dceb2457504c84dbd18f6fbaf1261a8451d0ebee6401099b9a` |
| `lessons/2026/12/2026-12-17/lesson.json` | `5b0630049faf4910d0316faad7a36ff307c2eeeaa61c06f9d817078ab5dce0a8` |
| `lessons/2026/12/2026-12-17/lesson.md` | `faec99fff7ab9cba29f6a75ce29bcd40305e974bfff0cf54f8403ff5e6521b4f` |
| `lessons/2026/12/2026-12-17/manifest.json` | `ec56c2d8b61668c013307373ab0394991c0bec969c1581aa5f11af877924d242` |
| `vocabulary/vocabulary-index.json` | `33fdbee13f6120b380f01952e56bc5d8721e45e3000c8e19107547677e4220bc` |
| `schemas/lesson.schema.json` | `51d2cd6ffc90d8a5ec93e217ecc2588ea6c41204545b9c6e016c2d8fdb040b14` |
| `schemas/manifest.schema.json` | `95be45c4346415c9bb7330bd4590f536066e877695c2e10301b71af3b1c4f509` |
| `schemas/vocabulary.schema.json` | `53526e3905e4c34928c3b30f76c38539d6b210cd2f834f1cdb64e1c9d8e046db` |

content_hash 三處一致：`602e6a0aa89fbd6c1e602ec3b8c7d533d5e0a7b1e05670d02e92585108733b5e`（index/lesson/manifest，測試斷言）。不可變快照未覆寫；純靜態 GitHub Pages，無後端依賴。

## Test results

`node --test tests/viewer.test.mjs`：**13/13 PASS**（抽出 shipped 純函數區段，以真實封存 lesson＋manifest 驗證）。

涵蓋：hash 一致；卡片由 JSON 產生（韓文/中文/單位/分類/整卡 button）；參考價＋既有 sticker、無教學價標籤/CTA/原價/促銷字樣/羅馬拼音/描述；圖片不因 unverified 阻擋（img＋本地資產優先＋alt＋onerror 鏈、直連來源入 fallback、網頁來源不作 src、缺圖 placeholder）；分類分組順序/合併/無分類無標題/無空區；verified promotion badge 與 12 種無效案例不顯示；促銷型 sticker 抑制；詳細頁完整內容＋圖片＋歸屬＋rights_status；課程區段（會話/單字/文法/發音/測驗/hash/封存連結、無 disclaimer）；搜尋篩選與排序；escape；密度 breakpoint（2/3/4/5 欄、gap 6px、16/10、圓角 6px、focus、手機不退 1 欄）。

響應式證據：CSS breakpoint 與格線規則經測試斷言；**390/768/1440px 實際瀏覽器渲染、水平溢出與截圖 NOT VERIFIED**（本機無瀏覽器）。部署驗證見下節（Pages build＋curl）。

## Acceptance Criteria（本版 AC-01～AC-12）

| AC | 狀態 | 證據 |
|---|---|---|
| AC-01 Realistic dense supermarket DM appearance | NOT VERIFIED | 高密度結構/CSS/分類色條/sticker 已實作並經邏輯測試；實際視覺呈現無瀏覽器實測，不宣稱已驗證 |
| AC-02 Compact masthead and date section | PASS | masthead padding 7px、標題 clamp 23–34px、日期/主題右側、黑底公告條（shipped CSS/HTML） |
| AC-03 Tight product grid with minimal whitespace | PASS | 外距 6px、卡距 6px、卡內距 5–8px、圓角 6px；測試斷言 gap/breakpoint |
| AC-04 Product images do not dominate card height | PASS | aspect-ratio 16/10（前版 4/3）、object-fit cover、placeholder 緊湊；測試斷言 |
| AC-05 Price is visually prominent | PASS | `.price` 紅色 clamp 23–31px/900；測試斷言價格與 class |
| AC-06 Product categories are grouped where applicable | PASS | groupByCategory＋分類色標題；測試斷言 과일/정육/간식 分組、順序、無空區 |
| AC-07 No teaching-price labels or disclaimer banner | PASS | shipped HTML grep「教學示範價」0 筆、無 price-strip；卡片/詳細/區段測試斷言 |
| AC-08 No separate learning CTA | PASS | grep「點開學韓文」0 筆；整卡 button、無 CTA 元素；測試斷言 |
| AC-09 Entire product card opens the correct lesson detail | NOT VERIFIED | 整卡 `<button data-product-id>`＋click handler＋深連結邏輯與測試覆蓋映射；實際點擊/鍵盤操作無瀏覽器實測 |
| AC-10 All existing learning content remains available | PASS | 詳細頁與課程區段測試逐欄斷言（單字/發音/會話/文法/測驗/歸屬/hash） |
| AC-11 Responsive tests pass at 390px, 768px and 1440px | NOT VERIFIED | breakpoint 2/3/4/5 欄經 CSS 測試；三寬度實際渲染/溢出無瀏覽器證據 |
| AC-12 No changes to Messenger or local learning records | PASS | 本版 diff 僅 `docs/index.html`、`tests/viewer.test.mjs`、本報告；封存檔案 hash 前後一致 |

## Deployment

- 實作 commit `2708eda` 已 push main；本報告隨後 push。
- GitHub Pages：https://ergeargwer.github.io/korean-learning-archive/ （main /docs）
- 部署驗證（build 狀態＋curl 關鍵標記）在報告 push 後執行，結果記錄於交付回報；未就緒項目標 NOT VERIFIED，不虛構成功。

## Remaining risks / NOT VERIFIED

- 390/768/1440px 瀏覽器渲染、溢出、點擊與鍵盤操作未實測（AC-01/09/11）。
- 삼겹살／호빵 照片目前無可載入圖片檔（本地資產未同步、來源為網頁），顯示緊湊 placeholder；媒體同步進封存後載入鏈自動生效。
- 音檔二進位仍未同步至公開封存（詳細頁標待同步，無假播放入口）。

停止於本 feature，不自動開始下一 phase。

---

## Update 2026-12-18 — LOVE MART header banner + density fill fix

用戶提供標頭圖片（紅底「LOVE 樂夫超市 LOVE MART」中英文店名、代言人抱大蔥比讚、대파도 특가!、오늘도 LOVE 마트!），指定用作 DM 標頭；同時套用密度修正（商品少／每類一件時單一填滿 grid＋卡片分類條，商品多維持分類分區）。

- 圖片：原圖 1284×642、325KB，最佳化（品質 82、progressive、去 EXIF、不放大）為 `docs/assets/love-mart-header.jpg` 1284×642、162KB，完整保留店名與代言人。
- Masthead：文字標題改全寬 banner 圖（max-width 1400px 置中、高度 clamp(150px,42vw,380px)、object-fit cover、object-position 50% 22% 保店名與代言人臉可見），alt 含「LOVE MART 樂夫超市」，sr-only h1 與 `<title>` 同步 LOVE MART 樂夫超市；日期·主題·程度公告條保留於標頭下方。
- 密度修正：1–5 件或每類單件時 `.dm-grid--fill` 填滿列寬（3 件手機 2 欄、≥640px 3 欄），分類改卡片頂部彩色條；多商品同類多件維持分區。
- 未改封存 lesson/index/manifest/vocabulary/schemas 與 content hash；未碰 Messenger、SQLite、Phase 2.3；搜尋篩選、歷史選擇器、整卡點擊、價格與圖片規則不變。
- 測試：`node --test tests/viewer.test.mjs` **14/14 PASS**（新增標頭 banner 斷言：title、img src/alt、高度受控、公告條保留、舊文字 masthead 移除、圖片大小與 JPEG magic）。
- 實作 commit `441ae55` 已 push main；Pages 部署驗證（build＋curl 頁面與標頭圖）結果記錄於交付回報。
- AC 更新：AC-01 密度結構已修正（填滿 grid），實際視覺仍 NOT VERIFIED（無瀏覽器實測）；AC-09 點擊、AC-11 三寬度維持 NOT VERIFIED；其餘 AC 狀態不變。
