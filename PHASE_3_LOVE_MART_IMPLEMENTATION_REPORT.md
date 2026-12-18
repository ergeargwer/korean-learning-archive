# Phase 3 LOVE MART — Canonical Learning Content Consistency Report

> Scope of this report: **only** the mandatory Canonical Learning Content
> Consistency requirement (AC-25 ~ AC-33), implemented in the Archive
> Viewer (`docs/index.html`, repo `ergeargwer/korean-learning-archive`).
> The Phase 3 main specification (AC-01 ~ AC-24) has **not** been provided
> yet; no other Phase 3 functionality was implemented or expanded here.

## Audit findings (before implementation)

- One archived lesson: `sample-winter-01`, 2026-12-17, 3 products
  (`gamgyul` 감귤, `samgyeopsal` 삼겹살, `hoppang` 호빵), content_version
  `1.0.0`, content_hash `602e6a0a…33b5e` consistent across index / lesson /
  manifest.
- Products already carried a stable slug `id`; lesson `grammar[]` entries
  already referenced `product_id`; vocabulary, conversations, pronunciation
  and quiz live at lesson level.
- The viewer had a single DM entry point (selected lesson) and resolved
  detail directly from the lesson snapshot — no product → learning-content
  identity layer, no Complete/Daily distinction, no content versioning.

## Architecture

Single source of truth, two entry points:

- **Complete Product DM** (`전체 상품 · 完整商品 DM`): every known product
  once, at its current published learning-content version.
- **Daily Special DM** (`오늘의 특가 · 每日精選 DM`): the selected (default
  latest) lesson's products as a daily selection snapshot.
- Both render **display entries** that carry only display information
  (product_id, name, image reference, selected price, unit, category,
  sticker, display order, selection date) plus a
  `learning_content_id` + `learning_content_version` reference. Daily
  selection records contain **no** vocabulary, conversations, grammar,
  pronunciation or audio, and never generate a separate course.
- Card clicks from either DM go through the **one** resolution path
  `resolveLearningContent(registry, ref)`. A mismatched
  `learning_content_id` or unknown version is an explicit error, never a
  silent fallback. Detail is rendered from the resolved canonical content
  (`renderCanonicalDetail`), with product_id / learning_content_id /
  version / publication status shown in small type for verification.
- The registry is built at runtime from all archived lesson snapshots
  (oldest first) and also shipped as a deterministic generated file,
  `canonical/learning-content-index.json`
  (regenerate: `node scripts/build-canonical-index.mjs`, which uses the
  exact pure functions shipped in `docs/index.html`; no timestamps, so
  regeneration is byte-stable and test-verified).
- Immutable lesson snapshots, `index.json`, manifest, vocabulary index and
  content hashes are untouched (SHA-256 verified before/after).
  Messenger mechanism, local SQLite and the Phase 2.3 review system are
  untouched.

## ID and version rules

- `product_id`: deterministic slug from archived data
  (`product.id`, falling back to romanization). Same product in any lesson
  → same `product_id` (`gamgyul`, `samgyeopsal`, `hoppang`).
- `learning_content_id`: exactly one per product, `lc-<product_id>`
  (`lc-gamgyul`, `lc-samgyeopsal`, `lc-hoppang`).
- `learning_content_version`: `<archived content_version>+<12-hex hash of
  the canonical content>` (e.g. `1.0.0+38c9f4734039`). Identical content
  across lessons yields the identical version (no phantom revisions); any
  content revision yields a new version. Revisions add a version and move
  `current_version`; historical versions are preserved and historical
  daily snapshots keep resolving the version they recorded, so they remain
  reproducible and are never silently rewritten. The Complete DM and the
  current Daily DM both reference `current_version`, hence the same
  published version.
- Canonical content fields (from real archive data; absent fields stay
  null/[], never invented): Korean name, Revised Romanization, Traditional
  Chinese, description, pronunciation notes, related vocabulary + related
  words, shopping conversations, example sentences, grammar (filtered by
  `product_id`), audio references, level, publication status
  (`published`), source lesson id/date, version.

## Files changed

- `docs/index.html` — canonical registry/resolution pure functions,
  Complete/Daily toggle, display-entry rendering, canonical detail.
  Dense DM layout, LOVE MART header, search/filters, history selector and
  whole-card click behavior preserved.
- `canonical/learning-content-index.json` — new generated registry file.
- `scripts/build-canonical-index.mjs` — deterministic regeneration.
- `tests/canonical.test.mjs` — new AC-25~33 tests (12 tests).
- `PHASE_3_LOVE_MART_IMPLEMENTATION_REPORT.md` — this report.

## Test evidence

`node --test tests/canonical.test.mjs tests/viewer.test.mjs` → **26/26
PASS** (12 new canonical + 14 existing viewer regression). Tests exercise
the exact pure-function block shipped in `docs/index.html` against the
real archived lesson, plus a synthetic revised second lesson. Identity is
asserted on identifiers and deep equality of every learning section —
not on visual similarity. Covered: stable ids, unique content ids,
both-entry-point id/version equality and same canonical object, exact
section identity + identical rendered detail bytes, daily snapshot field
whitelist/blacklist, no version creation by daily selection, revision
preserving history, historical snapshot reproducibility, mismatch/unknown
rejection, identical-content version stability, shipped index file equals
deterministic regeneration.

## Acceptance criteria AC-25 ~ AC-33

| AC | Status | Evidence |
|---|---|---|
| AC-25 stable product_id | PASS | deterministic slug; cross-lesson same id; missing id source throws |
| AC-26 canonical learning_content_id | PASS | one `lc-<product_id>` per product, unique, present on every version |
| AC-27 both DMs same learning_content_id | PASS | per-product equality + same resolved object |
| AC-28 both DMs same version | PASS | per-product version equality; both reference current_version |
| AC-29 daily selection creates/duplicates no learning content | PASS | display-field whitelist, learning-field blacklist, version set unchanged after snapshot build |
| AC-30 update creates new version, history preserved | PASS | synthetic revised lesson + `reviseLearningContent`; old version intact, duplicate version rejected |
| AC-31 historical daily snapshots reproducible | PASS | snapshot recorded before revision still resolves its recorded version/content after revision |
| AC-32 automated identity/version tests | PASS | `tests/canonical.test.mjs`, 12 tests, shipped index regeneration equality |
| AC-33 regression: sections identical across entry points | PASS | deep equality of vocabulary/conversations/grammar/pronunciation/audio/examples + identical detail HTML |

NOT VERIFIED: in-browser click-through of the Complete/Daily toggle and
detail at 390/768/1440px (no browser in this environment; logic, rendered
HTML and identifiers are test-verified, deployment is curl-verified).
Phase 3 AC-01 ~ AC-24: not provided, not implemented, not assessed.

## Deployment

- Commit: see git log (`[Mia] Phase 3 canonical learning content consistency (AC-25~33)` + report commit).
- GitHub Pages: https://ergeargwer.github.io/korean-learning-archive/
  (build status and HTTP verification recorded at delivery).

## DM format consistency — 總 DM 與各天促銷 DM 同一格式 (2026-12-18)

User requirement: the Complete Product DM （總 DM, 전체 상품) and every
day's Daily Special / promotional DM （各天促銷 DM, 오늘의 특가) must use
exactly the same DM format — dense supermarket-flyer layout, LOVE MART
masthead, category bars, product-card hierarchy, price and sticker
presentation. Only the product collection may differ (all products vs the
day's selection).

Audit found the two entry points already shared `renderCard` and CSS, but
three format divergences remained:

1. Card markup carried a `data-entry-point` attribute, so the same
   product's card HTML differed between DMs.
2. Category-bar color was assigned by position within the collection, so
   the same product could render with a different category color in the
   Complete DM (sorted by product_id) than in a Daily DM (lesson order).
3. Layout branched on collection size: few-product / single-per-category
   collections used one filled grid with category bars, while larger
   multi-product collections switched to full-width category section
   heads — so a growing Complete DM would have changed format relative to
   every Daily DM.

Fix: one rendering path, `renderDMFormat(entries, manifest, base, now)`,
used by both entry points (and by `renderDMSections` for a lesson's
products). Always the same wrapper (`dm-grid dm-grid--fill`, fill rules
only widen few-product rows), category always as the colored bar on the
card, category color a deterministic function of the category itself, no
entry-point marker in card markup, category section-head CSS removed.
Canonical consistency (AC-25~33), search/filters, history selector,
whole-card click, archived snapshots and content hashes unchanged
(SHA-256 verified before/after); Messenger, SQLite and Phase 2.3 untouched.

Evidence: `node --test tests/viewer.test.mjs tests/canonical.test.mjs` →
**29/29 PASS** (3 new format-consistency tests): same product's card is
byte-identical in Complete and Daily HTML; wrapper identical modulo
`data-count`; card format unchanged in a 12-product catalog, alone in a
one-product daily DM, and under reversed collection order; shipped code
contains exactly one DM-grid markup site and one product-card markup site.
NOT VERIFIED: in-browser visual comparison at 390/768/1440px (no browser
in this environment).

## Addendum — Per-product lesson + stamp card (2026-12-18)

User feedback: the product detail teaching was dull (static text, word
lists, "audio pending sync" lines). Detail pages now follow the earlier
app style, per product:

- **應用例句 (applied examples)**: 3 per product, Korean + Traditional
  Chinese + romanization + usage note, each with play/slow buttons.
  Curated lines for 감귤 （問甜不甜/一箱）, 삼겹살 （幾人份/烤/包菜）,
  호빵 （紅豆/熱的）; deterministic template fallback from archived
  fields for future products. No prices/promotions invented.
- **應用對話 (spoken dialogue)**: guest/staff chat bubbles (left grey,
  right yellow) with big Korean, Chinese, romanization, play + slow.
  Speech uses browser `speechSynthesis` ko-KR (rate 0.9 / slow 0.55),
  no dependency on unsynced audio files; unsupported browsers get a
  friendly fallback note. All "音檔待同步" lines removed (audio
  references kept small in the source/ids panel).
- **商品測驗 (per-product quiz)**: 4 multiple-choice questions
  （韓→中 / 中→韓 / 相關單字 / 實用會話）, distractors deterministic from
  other products and related words, immediate feedback, wrong answers
  can retry; all correct = quiz complete.
- **集章 (stamp card)**: completing a product quiz earns 1 LOVE MART
  seal （紅圓章 CSS/SVG-style, no external image). Same product max
  1 stamp/day, next day can earn again. Records in localStorage
  (`love-mart-stamps-v1`, date + product_id); 25-slot card shown on the
  DM home and in detail. At 25: copy a redemption message (with
  completion date) + open Messenger to paste/send to the store manager
  (nothing auto-sent, no credentials), then reset the card after
  redeeming (with confirmation).
- Consistency: lesson/quiz/stamp state derive from canonical content +
  product_id, so Complete DM and Daily DM show identical teaching
  (byte-identical detail HTML asserted in tests). Archived snapshots,
  index, manifest, vocabulary, canonical index and content hashes
  unchanged (SHA-256 before/after); Messenger scheduling, SQLite and
  Phase 2.3 untouched.

Evidence: `node --test tests/viewer.test.mjs tests/canonical.test.mjs
tests/lesson-stamp.test.mjs` → **38/38 PASS** (9 new): per-product
examples/dialogue/quiz present and distinct, deterministic generation,
both-entry-point teaching identity, quiz answers correct, speech plan
ko-KR normal/slow + fallback, stamp same-day dedupe / next-day re-earn /
25-full redeem trigger / reset / defensive storage parsing.
NOT VERIFIED: actual speech audio quality and in-browser clicking /
390/768/1440px layout (no browser in this environment).

## Addendum — Quiz: 10 questions, stamp only at 100, Korean speech everywhere (2026-12-18)

User spec (Messenger, 2026-12-18): 「測驗題目固定為10題，100分才可以蓋章，
題目中有韓文的部分都有語音播放功能」

- **Exactly 10 questions per product**, deterministic from the product's
  canonical content (single source of truth, so Complete DM and Daily DM
  ask identical questions): product name 韓→中 / 中→韓 (2), related words
  韓→中 ×3 + 中→韓 ×1 (4), applied example comprehension + production
  (2), applied dialogue comprehension (1; line chosen to not duplicate an
  example prompt), practical sentence 「請給我…」 (1). Distractors are
  deterministic from other products / related words; generic vocabulary
  is only a last-resort filler so future products with no related words
  or examples still get exactly 10 valid questions (romanization /
  dialogue-template substitutes). Options are always 4, unique, with a
  unique reachable answer; prompts are unique. No prices/promotions are
  quizzed or invented.
- **Scoring / submit flow**: 10 points per question, 100 total. Learners
  select all 10 (changeable before submitting; progress counter shown,
  submit disabled with a remaining-count hint until complete), then
  交卷計分. Only a perfect 100 earns a stamp (`submitQuiz` grades first,
  stamps only when passed; existing rules unchanged — same product max
  1 stamp/day, 25-slot card, redeem message + reset). Below 100: no
  stamp, per-question review （你的答案 / 正解） and a 再測一次 retake
  button that resets selections. Old copy （全部答對 / 答錯可以再選）
  removed; UI states 「10題・每題10分・100分才可以蓋章」.
- **Speech on every Korean segment**: `koreanSpeechText` extracts the
  Hangul segment of each prompt/option; prompts with Korean get
  play + slow buttons, every Korean option gets its own play button
  (sibling of the select button, never nested, so playing never selects
  or submits), and Korean correct/your answers in the review also get
  play buttons. Playback reuses `speechSynthesis` ko-KR (0.9 / slow
  0.55) with the existing friendly unsupported-browser fallback.
  Mobile: options collapse to one column under 560px so play buttons
  never squeeze the option text.
- Archived snapshots, index, manifest, vocabulary and canonical index
  unchanged (SHA-256 before/after verified); Messenger scheduling,
  SQLite and Phase 2.3 untouched; no other phase advanced.

Evidence: `node --test tests/canonical.test.mjs tests/viewer.test.mjs
tests/lesson-stamp.test.mjs` → **42/42 PASS** (4 new): exactly-10 +
unique prompts/options per product, fallback product still 10,
scoring 9/10=90 no stamp / 10/10=100 stamp / incomplete cannot stamp,
rendered-HTML `data-speak` coverage for every Korean prompt and option
(count-checked, no nested buttons), review score + Korean-answer play
button, both-entry-point detail identity unchanged.
NOT VERIFIED: in-browser clicking (select / submit / retake / play),
actual speech audio, and 390/768/1440px layout (no browser in this
environment).

## Addendum — Stamp card as standalone item: masthead button + modal (2026-12-18)

User spec (Messenger, 2026-12-18): 「集點卡為單獨顯示的項目，在標頭右邊
設計一個按鈕或是建議方式，點選後開啟集點卡」

- **Masthead button**: a pill button overlaid on the right side of the LOVE
  MART banner — bottom-right corner, because top-right holds the
  대파도 특가 speech bubble and the spokesperson's face is centre-frame;
  this corner only overlays the scallion bag. White semi-opaque pill, red
  seal-style border, 「도장 集點卡」 plus a red live-progress chip
  (`stampProgressText`, e.g. 3/25), 44px tap target, smaller padding under
  560px. Progress refreshes on load (before lessons fetch), on earning a
  stamp, and on reset (`updateStampUI`); aria-label announces the count.
- **Standalone modal**: clicking the button opens a centred dialog
  (`role=dialog`, `aria-modal=true`, labelled 集點卡） with the full
  25-slot card, progress, rules, and — when full — copy-redeem-message /
  open-Messenger / reset, all working inside the modal. Closes via ✕,
  backdrop click, or Esc; focus moves to the close button on open, Tab is
  trapped inside, focus returns to the opener on close, and background
  scrolling is locked (`body.modal-open`). Card re-renders fresh on open.
- **Inline cards removed**: `#stampHome` (home) and `#stampDetail`
  (product detail) rendering deleted; the card exists only in the modal.
  A perfect-100 quiz result gains a 「查看集點卡」 button that opens the
  modal directly (absent below 100).
- **Rules unchanged**: 10 questions, stamp only at 100, same product max
  1/day, 25 slots, redeem + reset, and the same localStorage key
  (`love-mart-stamps-v1`) so existing stamps survive. Canonical
  consistency, DM format, quiz speech untouched. Archived snapshots,
  index, manifest, vocabulary and canonical index unchanged (SHA-256
  before/after verified); Messenger scheduling, SQLite and Phase 2.3
  untouched.

Evidence: `node --test tests/canonical.test.mjs tests/viewer.test.mjs
tests/lesson-stamp.test.mjs` → **45/45 PASS** (3 new): progress label
0/25 · 3/25 · 25/25 · capped, masthead button + hidden modal dialog
markup and no inline card in home/detail HTML, 查看集點卡 only on a
perfect score; stamp/quiz/DM/canonical tests unregressed.
NOT VERIFIED: in-browser clicking (open/close/Esc/focus), and
390/768/1440px layout incl. button overlap on the banner (no browser in
this environment).

## Addendum — Biweekly Complete DM editions + history search removal (2026-12-18)

User specs (Messenger, 2026-12-18): 「總dm 每兩週更新一版（星期一更新）
商品數量25～30件」 and 「去除歷史教材搜尋功能」. No fake edition was
published today; the first edition is scheduled Monday 2026-12-21.

### Biweekly editions （總 DM 雙週版次）

- **Cadence/anchor**: first edition Monday **2026-12-21**, then every
  14 days (2027-01-04, 01-18, 02-01, …). Each edition runs 14 days
  (Monday to the Sunday after next, e.g. 12/21–1/3), 25–30 products.
  `isEditionPublishDate()` enforces Monday + anchor alignment;
  off-cadence Mondays are rejected.
- **Data model**: `editions/index.json` (anchor/cadence/edition list,
  currently empty) + one immutable `editions/edition-<publish_date>.json`
  snapshot per edition (schema: `schemas/edition.schema.json`).
  An edition carries theme （韓+繁中）, period, `price_notice`
  （教學示範價）, and 25–30 entries of **display information +
  canonical `learning_content_id`/`learning_content_version`
  references only** — the AC-29 principle. Learning content itself
  stays in the canonical registry, sourced from the edition Monday's
  archived lesson snapshot; `validateEdition()` rejects copied
  learning fields (related/sentence/grammar/audio/…), counts outside
  25–30, non-Monday/off-cadence dates, non-14-day periods, duplicate
  product_ids, and canonical references that do not exist or match.
  Historical edition files are never rewritten by a newer edition.
- **Viewer behaviour**: Complete DM shows the current edition's
  25–30 products with a banner （主題 + 「12/21–1/3 版 · 28件」);
  a 版次 selector (complete mode only, when editions exist) can open
  historical editions reproducibly. Before the first edition — or if
  the edition index/snapshot is missing or invalid — it falls back to
  the full catalog (currently 3 products) and says so in the banner.
  Daily Special stays 1–3 products, rotating deterministically by day
  within an edition lesson. Same product card/detail bytes identical
  across edition Complete DM and Daily Special (tested).
- **Publishing tooling**: `scripts/build-edition.mjs --lesson <id>
  --theme-ko … --theme-zh …` builds + validates the snapshot with the
  viewer's own pure functions and registers it in the index; refuses
  to overwrite a published edition with different content.
  `BIWEEKLY_DM_RUNBOOK.md` is the schedule agent's step-by-step:
  anchor formula, seasonal theme principles, category mix
  (28-product example), per-product canonical fields, example/
  dialogue/10-question quiz generation, placeholder-only images when
  rights are unverified, teaching-demo prices only, publish steps
  (lesson snapshot → indexes → canonical regeneration → build-edition
  → tests → commit `[Mia]` → push → Pages verify → Messenger report),
  and keep-the-old-edition failure handling.

### History archive search removal （去除歷史教材搜尋）

- Removed the whole home-page 「歷史教材封存」 block: heading, search
  input （搜尋韓文、中文、拼音）, year/month/theme/level filters,
  history lesson card list, and the footer immutable-archive note.
- Dead code cleaned with it: `filterLessons`, `renderArchive`, its
  event listeners and filter-population code, archive/lcard CSS.
  Date-lesson selector, DM toggle, edition selector, detail-page
  source/content-hash info, and all data loading for canonical/edition
  resolution remain. No data files were deleted: lessons/, index,
  manifest, vocabulary and canonical index are byte-unchanged
  (SHA-256 before/after verified).

Evidence: `node --test tests/canonical.test.mjs tests/viewer.test.mjs
tests/lesson-stamp.test.mjs tests/edition.test.mjs` → **54/54 PASS**
(9 new edition tests: cadence/anchor, 28-product fixture renders
Complete DM, 24/31 rejected, Monday/period validation, duplicate id
and bad canonical reference rejection, daily ≤3 rotation + identical
card/detail bytes, current/historical/fallback selection, shipped
empty edition index + schema + runbook presence, optional-load glue;
history-removal assertions replace the old archive-search test).
Existing tests were also made index-order independent
(`sample-winter-01` lookup; canonical index regenerated from all
lessons) so future edition lessons do not break them.
NOT VERIFIED: in-browser clicking (edition selector, fallback banner)
and 390/768/1440px layout (no browser in this environment); the first
real edition publishes 2026-12-21 per the runbook.

### Catalog expansion: backfilled images + six new product types (2026-12-18)

User spec: 「更新缺漏圖片的商品，在總dm中新增各類型商品共六種（另外一提，
這這超商什麼都賣，房子車子不受限）」. Before the first biweekly edition
(2026-12-21), the Complete DM fallback catalog grows 3 → 9 products.

- Backfilled images: `samgyeopsal`（五花肉） and `hoppang`（紅豆蒸包子）
  were archived with web-page image sources (rights unverified) and no
  synced local asset, so they rendered as placeholders. AI-generated
  product images now live at `assets/products/samgyeopsal.jpg` /
  `hoppang.jpg` (800px JPEG) and take precedence through a display-layer
  override (`AI_GENERATED_IMAGES` in the viewer). The archived
  2026-12-17 snapshot, its content hash and canonical content/versions
  are untouched (SHA-256 verified); detail pages label these
  「圖片來源：AI 生成示意圖」 and no longer link the unverified pages.
- Six new product types in a new archived lesson
  `lessons/2026/12/2026-12-18/` (`love-mart-everything-01`,
  무엇이든 팔아요 · 什麼都賣）: 집 房子 (주거/住宅， 1채,
  350,000,000원), 자동차 汽車 (자동차/汽車， 1대, 29,900,000원),
  냉장고 冰箱 (가전/家電， 1대, 1,290,000원), 소파 沙發 (가구/家具，
  1개, 590,000원), 운동화 運動鞋 (패션/服飾， 1켤레, 89,000원),
  자전거 自行車 (레저/休閒運動， 1대, 349,000원). All prices are
  教學示範價. Each has full canonical content (romanization,
  pronunciation, description, 3 related words, practical sentence +
  grammar + scenario), curated examples/dialogue in
  `PRODUCT_LESSON_LINES`, the fixed 10-question quiz / Korean speech /
  100-point stamp flow, and its own AI-generated product image in
  `assets/products/`. Index, vocabulary index (ids 14–37) and canonical
  index (9 products) regenerated; existing product versions unchanged.
- Daily Special DM source is now the newest lesson; it still rotates
  exactly 3 picks per day, never all 6/9. Edition validation unchanged
  (25–30, anchor Mondays; `build-edition` still rejects this lesson).
- `BIWEEKLY_DM_RUNBOOK.md` selection principle updated: 樂夫超市什麼都賣 —
  edition selection is not food-limited (housing, cars, appliances,
  furniture, fashion, leisure all allowed; prices stay 教學示範價）.

Evidence: `node --test tests/*.test.mjs` → **59/59 PASS** (5 new
catalog-expansion tests: 9-product fallback + six distinct categories +
banner count, repo images exist and render as `<img>` not placeholder,
per-product curated lesson + exactly-10 quiz with unique options/answers,
daily ≤3 rotation, archived snapshot SHA unchanged + 9-product edition
rejected; 2 viewer image/attribution tests updated for the AI override).
NOT VERIFIED: in-browser viewing of the 9 cards/images and
390/768/1440px layout (no browser in this environment); images were
visually checked as files (subject correct, no text/brands/people).

### Catalog expansion: three snacks + three beauty products (2026-12-18)

User spec: 「新增零食及美妝商品各3個」. Before the first biweekly
edition (2026-12-21), the Complete DM fallback catalog grows 9 → 15.

- New archived lesson `lessons/2026/12/2026-12-18-snacks-beauty/`
  (`love-mart-snacks-beauty-01`, 간식과 화장품 · 零食與美妝; separate
  directory because 2026-12-18 already holds the everything lesson,
  same pattern: lesson.json/lesson.md/manifest.json, content_hash per
  runbook algorithm). Snacks （간식/零食）: 과자 餅乾零食 (1봉지,
  1,500원), 초콜릿 巧克力 (1개, 2,000원), 젤리 軟糖 (1봉지,
  1,200원). Beauty （화장품/美妝）: 립스틱 口紅 (1개, 12,000원),
  선크림 防曬霜 (1개, 15,000원), 마스크팩 面膜 (1장 — 장 is the
  natural counter for sheet masks, 1,000원). All prices 教學示範價.
- Each product: full canonical content (romanization, pronunciation,
  description, 3 related words, practical sentence + grammar +
  scenario), curated examples/dialogue in `PRODUCT_LESSON_LINES`, the
  fixed 10-question quiz / Korean speech / 100-point stamp flow, and
  its own AI-generated product image
  (`assets/products/{gwaja,chokollit,jelli,ripseutik,seonkeurim,maseukeupaek}.jpg`,
  800px wide JPEG, visually checked: subject correct, no
  text/brands/people; detail pages label 「圖片來源：AI 生成示意圖」).
- Index (3 lessons), vocabulary index (ids 38–61, total 61) and
  canonical index (15 products) regenerated; pre-existing entries and
  canonical versions verified unchanged, archived 2026-12-17 and
  2026-12-18 snapshots SHA-256 unchanged.
- `sortLessonsDesc` now breaks same-date ties by reverse index order
  (index appends, so the later entry is newer), making the
  snacks/beauty lesson the Daily Special source; it still rotates
  exactly 3 picks per day. Edition validation unchanged (25–30,
  anchor Mondays; `build-edition` rejects this 6-product lesson).

Evidence: `node --test tests/*.test.mjs` → **59/59 PASS**
(catalog-expansion assertions extended: 15-product fallback + banner
目前 15件， snack/beauty categories 3+3, repo images exist and render
as `<img>` not placeholder, per-product curated lesson + exactly-10
quiz with unique options/answers across all 12 expansion products,
daily ≤3 rotation from the newest lesson, both archived snapshots SHA
unchanged + old canonical versions unchanged + 15-product edition
rejected).
NOT VERIFIED: in-browser viewing of the 15 cards/images and
390/768/1440px layout (no browser in this environment); images were
visually checked as files.

## Addendum 2026-12-18 — Social-popular actual products + curiosity hooks

User corrections on 2026-12-18 superseded generic textbook products.
Active Complete DM fallback remains 15: original 3
(감귤/삼겹살/호빵) + 6 actual products + 3 snacks + 3 beauty.
The earlier generic lessons
(`love-mart-everything-01`, `love-mart-snacks-beauty-01`) remain archived
untouched on disk/history but are withdrawn from `index.json`, so they no
longer appear in Complete DM or Daily Special. New immutable lessons:
`love-mart-sns-popular-01` and `love-mart-actual-products-01`.
Vocabulary/canonical indexes were regenerated from active lessons only
(61 vocabulary entries, 15 canonical products); original 3 canonical
versions unchanged.

Snacks/beauty: 해태 허니버터칩, 오리온 꼬북칩 초코츄러스맛,
빙그레 바나나맛우유, 조선미녀 맑은쌀 선크림,
티르티르 마스크 핏 레드 쿠션, 라네즈 립 슬리핑 마스크 EX.
Actual products: 강남구 청담동 단독주택, 나이키 에어조던 1 한정판,
팝마트 크라이베이비, 테슬라 모델 Y, 삼성 비스포크 냉장고,
브롬톤 C라인. Each carries brand, hook, social badge,
netizen-recommendation reason with at least two checked sources
(`social.sources`, checked 2026-12-18), related category vocabulary,
practical sentence, curated examples/dialogue and the fixed
10-question/100-point stamp quiz. Prices are teaching demo prices;
magnitudes for house/shoes/car reference public reports noted in lesson
data. Images are AI-generated unbranded category illustrations, not
actual packaging/product photos (no swoosh, no character copy, no car
badge).

Curiosity hooks: every one of the 15 cards has a product-specific hook
and tap pill (`왜 인기예요? 點開看為什麼紅 →` for social products,
`눌러서 알아보기 點開看答案 →` otherwise), hover/press feedback, and
the detail page shows the recommendation-reason box in the first
screen before examples/dialogue/quiz. Complete/Daily cards remain
byte-identical through the single DM format path. Daily Special still
rotates exactly 3 from the newest lesson. Biweekly edition validation
unchanged (25-30 required; 15 rejected). Runbook now requires
social-popular actual products, source verification, hooks, and bans
textbook generic products.

Tests: 59/59 PASS (canonical, catalog-expansion, edition,
lesson-stamp, viewer). NOT VERIFIED: live browser click/hover feel and
speech listening on device; 감귤 external photo rights remain
unverified (pre-existing, not changed in this batch).

## Addendum 2026-12-18 — Real product images by source link

User spec: use actual product images. Implementation boundary:
third-party product photos are NOT downloaded or copied into this
public repo; each of the 15 Complete DM products displays the real
image by direct URL from its source site (`REAL_PRODUCT_IMAGES`
display-layer map in `docs/index.html`: url/source/sourcePage/
checkedDate), with attribution and original-page link in the detail
view. Load failure falls back to the existing AI-generated
illustration in the repo, then to the placeholder. Archived lesson
snapshots, manifests and index are untouched (SHA-256 verified).

Sources (checked 2026-12-18, cross-origin Referer curl 200 +
image content type for all 15; content visually confirmed):
brand-official for POP MART CRYBABY, Tesla Model Y, Samsung
Bespoke, Brompton JP store, Amoremall Laneige; official retail for
Oasis Market gamgyul, Coupang hoppang, Daiso Mall honey butter
chips, Olive Young Global TIRTIR, GS SHOP banana milk; retail/
platform for Hiver Jordan 1, Bluebasket turtle chips, Lookfantastic
Beauty of Joseon; listing/stock for Cheongdam detached house
(Realmir) and samgyeopsal (Crowdpic). No social-user photos, no
signed/expiring CDN URLs, no login/paywall/hotlink bypass.
Runbook §5 updated with the source-link image rule.

Tests: 59/59 PASS (image chain order real -> AI fallback,
attribution rendering, no signed URLs, snapshot SHA unchanged,
Complete/Daily card byte-identity). NOT VERIFIED: live browser
image loading / hotlink behaviour on device; source sites may
change or remove images later, in which case the AI fallback shows.

### Addendum correction (2026-12-18, same day): source upgrades + Cheongdam honesty fix

Parallel research returned stronger sources for five products; swapped in:
삼겹살 → Kurly 마켓컬리 retail photo; 나이키 에어조던 1 한정판 → Nike official
CDN product image; 빙그레 바나나맛우유 → Binggrae official product image;
조선미녀 맑은쌀 선크림 → Eland Mall 이랜드몰 retail image; 티르티르 마스크 핏
레드 쿠션 → TIRTIR official global store image. All re-verified HTTP 200 with
image content-type under cross-site Referer.

강남구 청담동 단독주택: no image could be verified as actually located in
Cheongdam-dong (visually suitable listing photos lack location provenance;
the one verifiable Cheongdam detached-house listing photo is a watermarked
2002 brick house). To avoid implying a specific real house, this product
reverts to the AI illustration with AI attribution. Final state: **14/15 real
source-linked images, 1/15 AI illustration (Cheongdam house)**.

### Addendum (2026-12-18): catalog completed to 25, Friday editions, daily DM removed, first edition published

User specs (2026-12-18): 「補齊至25件」, then same-day revision — update
day moves to **Friday** starting today, **all daily DM cleared**, and
today is the first edition.

- **10 new social-popular branded products** (lesson
  `love-mart-catalog-25-01`, vocabulary ids 62–101): 삼양 불닭볶음면
  (라면), 노티드 우유 생크림 도넛 (디저트), 메디큐브 에이지알 부스터 프로
  (뷰티 디바이스), 탬버린즈 퍼퓸 카모 (향수), 젠틀몬스터 소호 01(BR)
  선글라스 (패션), 삼성 갤럭시 Z 플립8 (스마트폰), 닌텐도 스위치 2 (게임),
  정관장 홍삼정 에브리타임 로얄 (건강식품, efficacy attributed only),
  노스페이스 1996 레트로 눕시 다운 자켓 (의류), 다이슨 에어랩 i.d.
  멀티 스타일러 (가전). Each: brand + specific product, curiosity hook,
  SNS 화제/網友激推 badge, ≥2 social sources checked 2026-12-18,
  teaching-demo price, curated 3 examples + dialogue, 3 related words
  incl. category word, practical sentence, fixed 10-question quiz
  (Korean speech, stamp only at 100). Catalog exactly **25**.
- **Real images**: 10/10 new products display real product images by
  source-site URL with attribution (SSG 이마트몰/SSG.COM/SSG 신세계백화점,
  Olive Young US, Gentle Monster official, Mozillion, Nintendo Korea
  official, Lotte ON, Lotte Home Shopping); AI illustrations in
  `assets/products/` are load-failure fallbacks. Third-party photos are
  not copied into the repo. SSG CDN requires a browser UA (403 for
  default curl UA) but serves 200 image/jpeg with browser UA +
  cross-site Referer. Overall 24/25 real source-linked, 1/25 AI
  (Cheongdam house, unchanged).
- **Friday cadence**: anchor **2026-12-18 (Friday)**, then every 14 days
  (2027-01-01, 01-15, 01-29, …). `isFriday()` replaces Monday checks in
  viewer/`validateEdition`; `editions/index.json` anchor/weekday,
  `scripts/build-edition.mjs`, schema description, runbook and viewer
  banner copy updated. Off-cadence Fridays and Mondays rejected.
- **Daily DM removed**: viewer 「오늘의 특가 每日精選 DM」 toggle,
  `buildDailySnapshot` rotation logic and daily copy deleted; only the
  Complete DM remains. Stamp card / quiz / detail unchanged. Formal DM
  is sent only on biweekly Friday edition publication, to customer
  陳采吟 (Messenger 1:1) by Mia — not by this implementation task.
- **First edition published today**: `edition-2026-12-18`
  (겨울 인기 상품 25선 · 冬季熱門商品25選, 25 products, period
  2026-12-18–12-31) built with the new
  `build-edition.mjs --catalog` mode from the complete catalog across
  archived lessons (display info + canonical references only). Complete
  DM shows this edition (period + 25件 banner); historical selector
  includes it. Old lesson snapshot SHAs unchanged (asserted in tests).
- Tests: **60/60 PASS** (catalog exactly 25, new-10 ids/categories/
  hooks/badges/sources/images, edition shipped 25 + banner, Friday
  cadence, no-daily assertions, 24-product edition rejected, old
  snapshot SHA unchanged). NOT VERIFIED: live browser clicking, speech
  hearing, 390/768/1440px layouts, real-image hotlink behaviour on
  device (curl cross-site Referer verified 200 for all 10).

### Addendum 2026-12-18 (later): test/intermediate data cleared from viewer

User screenshot: the 「選擇日期教材」 dropdown still listed intermediate
lessons (인기 상품 25선 · 熱門商品補齊 25 件 / 진짜 인기 상품 · 真實熱門商品 /
SNS 인기 상품 · 社群熱門商品 / 겨울 장보기 · 冬天逛超市) after the formal DM
was sent to the customer. Cleared:

- **Lesson/date picker removed**: 「選擇日期教材」 select, `selectLesson`
  switching path and dead pure helpers (`renderLessonSections`,
  `renderProductDetail`, `sortLessonsDesc`, `renderDMSections`) deleted.
  The viewer presents formal biweekly editions only; edition-2026-12-18
  (25 products) is the default and only content. 「選擇總 DM 版次」 lists
  validated formal editions only (currently 1), kept for future history.
- **Daily/test copy removed**: title/meta/announce no longer say 每日 DM;
  fallback banner pre-first-edition explainer deleted; product detail no
  longer shows dev copy (product_id / learning_content_id / version /
  publication_status / 音檔參照 / 封存檔案 lesson.json links / date+level
  badges). Source attribution, 網友激推原因 and 教學示範價 notices kept.
- **Data layer unchanged**: `index.json` lesson entries remain because the
  canonical learning content (25 products' detail/examples/dialogue/quiz)
  is sourced from those archived snapshots; removing them would break
  canonical resolution. They are now data sources only, never displayed.
  Snapshot files untouched (SHA asserted in tests). Vocabulary index
  product entries are exactly the 25 formal products (집/자동차 etc. occur
  only as related category words, not as withdrawn generic products).
- Tests: **60/60 PASS**, including new no-test-data marker assertions
  （選擇日期教材/lessonSelect/진짜 인기 상품/熱門商品補齊/每日 DM = absent)
  and edition-selector-formal-only. NOT VERIFIED: live browser clicking,
  speech hearing, mobile layouts.

## Addendum 2026-12-18 (evening): Korean speech playback fix

- **User report**: 「韓文按播音功能沒反應」 in Messenger's in-app browser.
  Root cause: playback relied solely on `speechSynthesis`, which silently
  fails in iOS/WKWebView (cancel()+immediate speak() race, voices not yet
  loaded, utterance GC). No visible feedback made it look dead.
- **Fix — pre-generated audio first**: `scripts/generate-audio.mjs`
  enumerates every `data-speak` string the viewer can render for the
  catalog + published editions (product names, examples, dialogue,
  practical sentences, related words, quiz prompts/options/review) by
  rendering through the viewer's own pure functions, dedupes, and
  synthesizes mp3s with edge-tts `ko-KR-SunHiNeural`
  (`scripts/edge_tts_synth.py`; websockets transport + system CA +
  proxy env, because stock edge_tts aiohttp fails behind the egress
  proxy). Files: `assets/audio/<sha256(text)[:16]>.mp3` +
  `speech-map.json`; text→file map injected into the viewer
  (`SPEECH_AUDIO_MAP` markers). **302 texts/files, 4.18 MiB**, all
  ffprobe-verified mp3.
- **Playback chain**: click → mp3 via `Audio` (slow = playbackRate 0.65
  + preservesPitch; tap again stops) → on load/play failure,
  speechSynthesis fallback (retained utterance ref, resume(),
  voiceschanged wait, cancel-then-delay) → total failure shows a toast,
  never silent. Button shows ♪ + pulsing green while playing.
  Quiz option play still never selects an answer.
- **Coverage gate**: `tests/audio-coverage.test.mjs` (4 tests) asserts
  every collected text has a non-empty mp3 and a viewer map entry;
  runbook step 8 requires `node scripts/generate-audio.mjs` +
  `--check` before each biweekly edition (coverage fail = no publish).
- Tests: **64/64 PASS**. NOT VERIFIED: actual playback inside
  Messenger's in-app browser on the user's phone (needs user confirm),
  audio naturalness spot-hearing.
