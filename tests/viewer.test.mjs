// Archive Viewer tests: exercise the exact pure-function block shipped in
// docs/index.html against the real archived lesson + manifest.
// Dense supermarket DM layout: no teaching-price label / disclaimer, no
// learning CTA, product images not blocked by rights_status, category
// sections, existing stickers shown, no invented promo claims.
// Run: node --test tests/viewer.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("docs/index.html", root), "utf8");
const pure = html.split("/*PURE-START*/")[1].split("/*PURE-END*/")[0];
const ctx = {};
vm.createContext(ctx);
vm.runInContext(pure + `
;this.__api = { esc, validatePromotion, imageSources, manifestEntry, cardModel,
  renderCard, renderDMSections, groupByCategory, renderProductDetail,
  renderLessonSections, sortLessonsDesc, placeholderHTML,
  REAL_PRODUCT_IMAGES, realProductImage, imageSourceHTML };`, ctx);
const api = ctx.__api;

const index = JSON.parse(readFileSync(new URL("index.json", root), "utf8"));
const entry = index.lessons.find(l => l.lesson_id === "sample-winter-01");
const lesson = JSON.parse(readFileSync(new URL(entry.lesson_url, root), "utf8"));
const manifest = JSON.parse(readFileSync(new URL(entry.manifest_url, root), "utf8"));
const BASE = "https://raw.githubusercontent.com/ergeargwer/korean-learning-archive/main/";
const NOW = new Date("2026-12-18T00:00:00+08:00");

test("archived JSON parses and content hash is consistent", () => {
  assert.equal(lesson.content_hash, entry.content_hash);
  assert.equal(manifest.content_hash, entry.content_hash);
  assert.equal(lesson.products.length, entry.product_count);
});

test("cards are generated from lesson JSON for every product", () => {
  for (const p of lesson.products) {
    const card = api.renderCard(p, manifest, BASE, NOW);
    assert.ok(card.includes(p.korean), p.id);
    assert.ok(card.includes(p.chinese), p.id);
    assert.ok(card.includes(p.unit), p.id);
    assert.ok(card.includes(p.categoryKo) && card.includes(p.categoryZh), p.id);
    assert.ok(card.includes(`data-product-id="${p.id}"`), p.id);
    assert.ok(card.startsWith('<button type="button" class="pcard"'), "whole card is a button: " + p.id);
  }
});

test("dense DM card: reference price, sticker, hook + tap pill, no price label", () => {
  for (const p of lesson.products) {
    const card = api.renderCard(p, manifest, BASE, NOW);
    assert.ok(card.includes(Number(p.teachingPrice).toLocaleString("en-US")), p.id);
    assert.ok(card.includes('class="price"'), "prominent price: " + p.id);
    assert.ok(card.includes(p.sticker), "existing sticker shown: " + p.id);
    assert.ok(!card.includes("教學示範價"), p.id);
    // curiosity hook + explicit tap pill on every card (2026-12-18 spec)
    assert.ok(card.includes('class="hook"'), "hook: " + p.id);
    assert.ok(card.includes('class="tap-pill"'), "tap pill: " + p.id);
    assert.ok(!card.includes(Number(p.originalPrice).toLocaleString("en-US")), "originalPrice leaked: " + p.id);
    // visible text only: ids and image URLs legitimately contain the slug and
    // percent-encoding; promo claims are a visible-text concern
    const visible = card.replace(/(?:data-[a-z-]+|src|alt|aria-label)="[^"]*"/g, "");
    assert.ok(!/特價|SALE|限時優惠|折扣|%/.test(visible), "promo claim leaked: " + p.id);
    assert.ok(!visible.includes(p.romanization), "romanization on card: " + p.id);
    assert.ok(!card.includes(p.description), "description on card: " + p.id);
  }
  // DM cards carry no teaching-price label; the disclaimer lives only
  // in the detail-page social-proof box, never on a card.
  assert.ok(html.includes("왜 인기예요?"), "social tap pill shipped");
  assert.ok(html.includes("눌러서 알아보기"), "generic tap pill shipped");
  assert.ok(!html.includes("price-strip"));
});

test("product images are not blocked by unverified rights_status", () => {
  for (const p of lesson.products) {
    assert.equal(api.manifestEntry(p, manifest).rights_status, "unverified", p.id);
    const card = api.renderCard(p, manifest, BASE, NOW);
    assert.ok(card.includes("<img"), "img rendered despite unverified: " + p.id);
    assert.ok(card.includes(p.imageAlt), "alt text: " + p.id);
    assert.ok(card.includes("onerror"), "fallback chain wired: " + p.id);
  }
  // 2026-12-18: real product image (source-site URL) first, AI
  // illustration in the repo as fallback, then archived fields.
  // Archived snapshot fields are untouched; a web-page imageSource is
  // never used as img src.
  const gamgyul = lesson.products.find(p => p.id === "gamgyul");
  for (const p of lesson.products) {
    const real = api.realProductImage(p);
    const srcs = [...api.imageSources(p, BASE)];
    if (real) {
      assert.equal(srcs[0], real.url, p.id + " real image first");
      assert.ok(real.source && real.sourcePage && real.checkedDate,
        p.id + " attribution data");
      const note = api.imageSourceHTML(p, null);
      assert.ok(note.includes("圖片來源：" + real.source), p.id + " source label");
      assert.ok(note.includes(real.sourcePage.replace(/&/g, "&amp;")), p.id + " source page link");
      assert.ok(note.includes("AI 生成示意圖"), p.id + " fallback labelled");
    }
    if (p.id === "samgyeopsal" || p.id === "hoppang") {
      assert.ok(srcs.includes(BASE + "assets/products/" + p.id + ".jpg"),
        p.id + " AI fallback in chain");
      assert.ok(!srcs.includes(p.imageSource),
        "web-page source not used as img src: " + p.id);
    }
  }
  // missing image fields / manifest never break rendering
  const bare = { ...gamgyul, id: "no-such-product", image: "", imageSource: "" };
  assert.ok(api.renderCard(bare, null, BASE, NOW).includes("placeholder"));
  assert.ok(api.renderCard(gamgyul, null, BASE, NOW).includes("<img"));
  assert.ok(api.placeholderHTML({ alt: "x", ko: "감귤", cat: "과일 · 水果" }).includes("감귤"));
});

test("one DM format at any collection size: filled grid + card category bars", () => {
  const groups = api.groupByCategory(lesson.products);
  assert.deepEqual([...groups.map(g => g.categoryKo)], ["과일", "정육", "간식"]);
  assert.ok(groups.every(g => g.products.length > 0));
  // 3 products, one per category: one filled grid, category as card bar,
  // no full-width section heads leaving empty grid tracks (density fix)
  const dm = api.renderDMSections(lesson, manifest, BASE, NOW);
  for (const frag of ["과일", "水果", "정육", "肉品", "간식", "點心", "cat-bar", "dm-grid--fill", 'data-count="3"'])
    assert.ok(dm.includes(frag), frag);
  assert.ok(!dm.includes("cat-head"), "no sparse single-card sections");
  assert.equal((dm.match(/class="pcard"/g) || []).length, 3);
  // larger collections use the SAME DM format as a daily DM: one filled
  // grid, category as card bar, never category section heads (format
  // consistency between 總 DM and 各天促銷 DM)
  const many = { products: [...lesson.products, ...lesson.products.map(p => ({ ...p, id: p.id + "-2" }))] };
  const dmMany = api.renderDMSections(many, manifest, BASE, NOW);
  assert.ok(!dmMany.includes("cat-head"), "no section-head layout branch at any size");
  assert.ok(dmMany.includes("cat-bar") && dmMany.includes('data-count="6"'));
  assert.equal((dmMany.match(/class="pcard"/g) || []).length, 6);
  // same-category products merge into one section; uncategorized gets no head
  const merged = api.groupByCategory([
    { categoryKo: "과일", categoryZh: "水果" }, { categoryKo: "과일", categoryZh: "水果" }, {}
  ]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].products.length, 2);
  const noCat = api.renderDMSections({ products: [{ ...lesson.products[0], categoryKo: "", categoryZh: "" }] }, manifest, BASE, NOW);
  assert.ok(!noCat.includes("cat-head")); assert.ok(!noCat.includes("cat-bar"));
});

const validPromo = {
  status: "verified", currency: "KRW", originalPrice: 10000, salePrice: 7900,
  sourceUrl: "https://example.com/promo", verifiedAt: "2026-12-17T09:00:00+09:00",
  validFrom: "2026-12-17T00:00:00+09:00", validUntil: "2026-12-24T23:59:59+09:00",
  scope: "테스트점"
};

test("verified in-period promotion validates and renders a badge", () => {
  assert.ok(api.validatePromotion(validPromo, NOW));
  const p = { ...lesson.products[0], promotion: validPromo };
  const card = api.renderCard(p, manifest, BASE, NOW);
  assert.ok(card.includes("驗證促銷"));
  assert.ok(card.includes("7,900"));
});

test("invalid promotions never render a badge or invented claims", () => {
  const cases = [
    undefined, null, {},
    { ...validPromo, status: "unverified" },
    { ...validPromo, sourceUrl: "" },
    { ...validPromo, sourceUrl: "http://example.com/promo" },
    { ...validPromo, verifiedAt: "not-a-date" },
    { ...validPromo, validUntil: "2026-12-17T23:59:59+09:00" }, // expired
    { ...validPromo, validFrom: "2026-12-19T00:00:00+09:00" },  // not yet valid
    { ...validPromo, salePrice: 10000 },                          // no reduction
    { ...validPromo, salePrice: -1 },
    { ...validPromo, currency: "" }
  ];
  for (const promo of cases) {
    assert.equal(api.validatePromotion(promo, NOW), null, JSON.stringify(promo));
    const p = { ...lesson.products[0], promotion: promo };
    assert.ok(!api.renderCard(p, manifest, BASE, NOW).includes("驗證促銷"), JSON.stringify(promo));
  }
});

test("promotional sticker claims are suppressed without verified promotion", () => {
  const p = { ...lesson.products[0], sticker: "限時特價 50% 折扣" };
  assert.ok(!api.renderCard(p, manifest, BASE, NOW).includes("限時特價"));
  const ok = { ...p, sticker: "겨울 제철!" };
  assert.ok(api.renderCard(ok, manifest, BASE, NOW).includes("겨울 제철!"));
});

test("product detail preserves full learning content, image and attribution", () => {
  for (const p of lesson.products) {
    const d = api.renderProductDetail(lesson, p, manifest, BASE, NOW);
    for (const frag of [p.korean, p.chinese, p.romanization, p.pronunciation, p.description,
                        p.sentence.korean, p.sentence.grammar])
      assert.ok(d.includes(frag), `${p.id} missing ${frag}`);
    assert.ok(d.includes("<img"), "detail image: " + p.id);
    assert.ok(!d.includes("教學示範價"), p.id);
    for (const w of p.related) assert.ok(d.includes(w.korean), p.id);
  }
  // 2026-12-18: detail shows the real-image source attribution with a
  // link to the original page; the AI illustration is labelled as the
  // load-failure fallback only. Archived fields stay untouched.
  for (const p of lesson.products) {
    const d = api.renderProductDetail(lesson, p, manifest, BASE, NOW);
    const real = api.realProductImage(p);
    assert.ok(real, p.id + " has real image");
    assert.ok(d.includes("圖片來源：" + real.source), p.id + " source label");
    assert.ok(d.includes(real.sourcePage.replace(/&/g, "&amp;")),
      p.id + " source page link");
    assert.ok(d.includes('rel="noopener noreferrer"'), p.id);
    assert.ok(d.includes(real.url.replace(/&/g, "&amp;")), p.id + " real img src");
  }
});

test("lesson sections preserve conversations, vocabulary, grammar, pronunciation, quiz", () => {
  const s = api.renderLessonSections(lesson, BASE, entry);
  assert.ok(s.includes(lesson.conversations[0].lines[0].korean));
  for (const v of lesson.vocabulary) assert.ok(s.includes(v.korean), v.korean);
  assert.ok(s.includes(lesson.grammar[0].grammar));
  assert.ok(s.includes(lesson.pronunciation[0].note));
  assert.ok(s.includes(lesson.quiz[0].prompt));
  assert.ok(s.includes(lesson.content_hash));
  assert.ok(s.includes(entry.lesson_url) && s.includes(entry.markdown_url) && s.includes(entry.manifest_url));
  assert.ok(!s.includes("教學示範價"), "price_notice not rendered as a disclaimer");
});

test("history archive search UI removed; latest lesson still sorts first", () => {
  const fake = [
    { date: "2026-12-17", title: "겨울 장보기" },
    { date: "2027-01-05", title: "봄 장보기" }
  ];
  assert.equal(api.sortLessonsDesc(fake)[0].date, "2027-01-05");
  // User spec 2026-12-18: the whole 歷史教材封存 search/browse block is
  // gone from the shipped page (data files themselves are untouched).
  for (const marker of ["歷史教材封存", "搜尋韓文、中文、拼音", "全部年份",
    "全部月份", "全部主題", "全部程度", "archiveGrid", "archiveEmpty",
    "renderArchive", "filterLessons", "教材為不可變歷史封存", "lcard"])
    assert.ok(!html.includes(marker), "history UI marker removed: " + marker);
  // DM entry points and date/edition selectors remain
  assert.ok(html.includes('id="lessonSelect"'));
  assert.ok(html.includes('id="editionSelect"'));
  assert.ok(html.includes('id="modeDaily"') && html.includes('id="modeComplete"'));
});

test("dynamic text is escaped", () => {
  const p = { ...lesson.products[0], korean: '<script>alert(1)</script>', chinese: '"><img src=x onerror=alert(1)>' };
  const card = api.renderCard(p, manifest, BASE, NOW);
  assert.ok(!card.includes("<script>alert"));
  assert.ok(!card.includes('"><img src=x'));
  assert.ok(card.includes("&lt;script&gt;"));
});

test("dense responsive grid breakpoints are present in shipped CSS", () => {
  assert.ok(html.includes("grid-template-columns:repeat(2,minmax(0,1fr))")); // mobile 2-col default
  assert.ok(html.includes("@media (min-width:640px)"));                      // tablet
  assert.ok(html.includes("grid-template-columns:repeat(3,minmax(0,1fr))")); // tablet 3-col
  assert.ok(html.includes("@media (min-width:1024px)"));                     // desktop
  assert.ok(html.includes("grid-template-columns:repeat(4,minmax(0,1fr))")); // desktop 4-col
  assert.ok(html.includes("@media (min-width:1280px)"));                     // wide desktop
  assert.ok(html.includes("grid-template-columns:repeat(5,minmax(0,1fr))")); // wide 5-col
  assert.ok(html.includes("gap:6px"));                                       // tight gaps
  assert.ok(html.includes("aspect-ratio:16/10"));                            // image does not dominate
  assert.ok(html.includes("border-radius:6px"));                             // no oversized e-commerce tiles
  assert.ok(html.includes(":focus-visible"));
  assert.ok(!html.includes("max-width:359px"), "mobile stays 2-column");
});

test("LOVE MART header banner is the DM masthead", () => {
  assert.ok(html.includes("<title>LOVE MART 樂夫超市"));
  assert.ok(html.includes('class="masthead-banner" src="assets/love-mart-header.jpg"'));
  assert.ok(html.includes('alt="LOVE MART 樂夫超市'));
  assert.ok(html.includes("object-fit:cover"));            // height-controlled banner
  assert.ok(html.includes("height:clamp(150px,42vw,380px)"));
  assert.ok(html.includes('id="announce"'));               // date/theme strip kept below header
  assert.ok(!html.includes('id="dmDate"'));                // old text masthead removed
  const jpg = readFileSync(new URL("docs/assets/love-mart-header.jpg", root));
  assert.ok(jpg.length > 20000 && jpg.length < 400000, "optimized header image size");
  assert.equal(jpg[0], 0xff); assert.equal(jpg[1], 0xd8);  // JPEG magic
});
