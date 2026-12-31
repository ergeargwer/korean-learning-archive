// Catalog expansion tests (2026-12-18 user specs): fill missing product
// images (samgyeopsal/hoppang AI images), add six new product types
// (the store sells everything, houses and cars included), then add
// three snacks + three beauty products. Complete DM fallback goes
// 3 -> 9 -> 15 -> 25 products before the first biweekly edition
// first Friday edition 2026-12-18 published, supplemented to 45; no daily DM.
// Run: node --test tests/catalog-expansion.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("docs/index.html", root), "utf8");
const pure = html.split("/*PURE-START*/")[1].split("/*PURE-END*/")[0];
const ctx = {};
vm.createContext(ctx);
vm.runInContext(pure + `
;this.__api = { buildCanonicalRegistry,
  buildCompleteCatalog, buildProductLesson, renderDMFormat,
  renderEditionBanner, selectCompleteEntries, imageSources, renderCanonicalDetail,
  aiImageOverride, validateEdition, resolveLearningContent,
  REAL_PRODUCT_IMAGES, realProductImage, imageSourceHTML,
  buildDialogue, DIALOGUE_SCENARIOS };`, ctx);
const api = ctx.__api;
const plain = v => JSON.parse(JSON.stringify(v));
const BASE = "https://raw.githubusercontent.com/ergeargwer/korean-learning-archive/main/";
const NOW = new Date("2026-12-18T15:13:00+08:00");

const index = JSON.parse(readFileSync(new URL("index.json", root), "utf8"));
const lessons = index.lessons.map(e =>
  JSON.parse(readFileSync(new URL(e.lesson_url, root), "utf8")));
const registry = api.buildCanonicalRegistry(lessons);
const catalog = api.buildCompleteCatalog(lessons, registry);
const NEW_IDS = ["cheongdam-dandokjutaek", "eoeojodeon-hanjeongpan",
  "keuraibeibi", "teseulla-modeul-wai", "biseupokeu-naengjanggo",
  "beuromteun-jajeongeo"];
const SNACK_IDS = ["heonibeoteochip", "kkobukchip-choko", "bananamatuyu"];
const BEAUTY_IDS = ["malgeunssal-seonkeurim", "maseukeu-pit-kusyeon",
  "rip-seulliping-maseukeu"];
const OLD_GENERIC_IDS = ["jip", "jadongcha", "naengjanggo", "sopa",
  "undonghwa", "jajeongeo", "gwaja", "chokollit", "jelli",
  "ripseutik", "seonkeurim", "maseukeupaek"];
const EXPANSION_IDS = [...NEW_IDS, ...SNACK_IDS, ...BEAUTY_IDS];

test("complete DM fallback shows exactly 59 products (45 + 14 new 2027-01-01)", () => {
  assert.equal(catalog.length, 59);
  const ids = catalog.map(e => e.product_id);
  for (const id of [...EXPANSION_IDS, "gamgyul", "samgyeopsal", "hoppang"])
    assert.ok(ids.includes(id), id);
  const cats = NEW_IDS.map(id =>
    catalog.find(e => e.product_id === id).categoryKo);
  assert.equal(new Set(cats).size, 6, "six distinct categories: " + cats);
  assert.ok(cats.includes("주거") && cats.includes("자동차") &&
    cats.includes("완구"), "actual house/car/toy included");
  for (const id of OLD_GENERIC_IDS)
    assert.ok(!ids.includes(id), "old generic withdrawn: " + id);
  for (const id of SNACK_IDS) {
    const e = catalog.find(x => x.product_id === id);
    assert.equal(e.categoryKo, "간식", id + " snack category");
    assert.equal(e.categoryZh, "零食", id + " snack category zh");
  }
  for (const id of BEAUTY_IDS) {
    const e = catalog.find(x => x.product_id === id);
    assert.equal(e.categoryKo, "화장품", id + " beauty category");
    assert.equal(e.categoryZh, "美妝", id + " beauty category zh");
  }
  const selection = api.selectCompleteEntries([], catalog, "2026-12-18", "");
  assert.equal(selection.isFallback, true);
  assert.equal(selection.entries.length, 59);
  assert.ok(api.renderEditionBanner(selection).includes("目前 59件"),
    "banner count updated");
  const dm = api.renderDMFormat(selection.entries, null, BASE, NOW);
  assert.ok(dm.includes('data-count="59"'));
  assert.equal((dm.match(/class="pcard"/g) || []).length, 59);
  for (const ko of ["청담동 단독주택", "에어조던 1 한정판", "크라이베이비",
    "모델 Y", "비스포크 냉장고", "브롬톤 C라인", "허니버터칩",
    "꼬북칩 초코츄러스맛", "바나나맛우유", "맑은쌀 선크림",
    "마스크 핏 레드 쿠션", "립 슬리핑 마스크 EX"])
    assert.ok(dm.includes(ko), ko);
  // curiosity hooks + tap pills on all 25; social badges on the 22 actual
  assert.equal((dm.match(/class="hook"/g) || []).length, 59, "hooks");
  assert.equal((dm.match(/class="tap-pill"/g) || []).length, 59, "tap pills");
  assert.equal((dm.match(/class="social-badge"/g) || []).length, 56, "badges");
  assert.ok(dm.includes("왜 인기예요?"), "social tap pill");
});

test("real product image first, AI illustration fallback, never placeholders", () => {
  // 2026-12-18: actual product images displayed by source-site URL
  // (never copied into the repo); AI illustration is the fallback.
  let realCount = 0;
  for (const e of catalog) {
    const srcs = [...api.imageSources(e, BASE)];
    assert.ok(srcs.length >= 1, e.product_id);
    const real = api.realProductImage(e);
    if (real) {
      realCount++;
      assert.equal(srcs[0], real.url, e.product_id + " real image first");
      assert.match(real.url, /^https:\/\//, e.product_id + " https image");
      assert.ok(!/[?&](token|expires|signature|sig)=/i.test(real.url),
        e.product_id + " no signed/expiring URL");
      assert.ok(real.source && real.sourcePage && real.checkedDate,
        e.product_id + " attribution data");
      const note = api.imageSourceHTML(e, null);
      assert.ok(note.includes("圖片來源：" + real.source.replace(/&/g, "&amp;")),
        e.product_id + " source label");
      assert.ok(note.includes(real.sourcePage.replace(/&/g, "&amp;")),
        e.product_id + " source page link");
      // AI fallback still in the chain (except gamgyul, whose archived
      // asset was never synced; its chain ends at the recorded source)
      if (e.product_id !== "gamgyul")
        assert.ok(srcs.some(s => s.startsWith(BASE + "assets/products/")),
          e.product_id + " AI fallback in chain: " + srcs.join(","));
    } else {
      assert.ok(srcs[0].startsWith(BASE + "assets/products/"),
        e.product_id + " AI image first when no real image: " + srcs[0]);
    }
    for (const s of srcs.filter(x => x.startsWith(BASE))) {
      const rel = s.slice(BASE.length);
      if (rel === "assets/products/gamgyul.jpg") continue; // never synced
      assert.ok(existsSync(new URL(rel, root)), "image file exists: " + rel);
    }
  }
  assert.ok(realCount >= 10, "most products use real images: " + realCount);
  for (const id of ["samgyeopsal", "hoppang", ...EXPANSION_IDS])
    assert.ok(existsSync(new URL("assets/products/" + id + ".jpg", root)), id);
  const dm = api.renderDMFormat(catalog, null, BASE, NOW);
  assert.equal((dm.match(/<img/g) || []).length, 59, "59 imgs");
  assert.ok(!dm.includes('class="placeholder"'), "no placeholder cards");
  // AI override only for the two backfilled products
  assert.equal(api.aiImageOverride({ id: "samgyeopsal" }),
    "assets/products/samgyeopsal.jpg");
  assert.equal(api.aiImageOverride({ id: "gamgyul" }), null);
});

test("each new product: full content, curated lesson, 10-question quiz", () => {
  const allContents = Object.values(registry.products)
    .map(r => r.versions[r.current_version]);
  assert.equal(allContents.length, 59);
  for (const id of EXPANSION_IDS) {
    const content = allContents.find(c => c.product_id === id);
    assert.ok(content.korean && content.chinese_traditional &&
      content.romanization && content.description, id);
    assert.equal(content.related_words.length, 3, id + " related");
    assert.equal(content.example_sentences.length, 1, id + " sentence");
    const entry = catalog.find(e => e.product_id === id);
    assert.ok(Number.isFinite(entry.price) && entry.price > 0, id + " price");
    const lesson = api.buildProductLesson(content, entry, allContents);
    assert.equal(lesson.examples.length, 3, id + " examples");
    assert.equal(lesson.dialogue.length, 4, id + " dialogue");
    assert.ok(lesson.dialogueTitle.length > 0, id);
    assert.equal(lesson.quiz.length, 10, id + " quiz count");
    const prompts = new Set();
    for (const q of lesson.quiz) {
      assert.equal(q.options.length, 4, id + " options: " + q.prompt);
      assert.equal(new Set(q.options).size, 4,
        id + " unique options (no duplicate answer): " + q.prompt);
      assert.ok(q.answerIndex >= 0 && q.answerIndex < 4, id);
      assert.ok(!prompts.has(q.prompt), id + " duplicate prompt: " + q.prompt);
      prompts.add(q.prompt);
    }
    assert.ok(content.brand && content.brand.ko, id + " brand");
    assert.ok(content.hook, id + " hook");
    assert.ok(content.social_proof && content.social_proof.reason &&
      content.social_proof.sources.length >= 2, id + " social proof");
    const detail = api.renderCanonicalDetail(content, entry, null, BASE, NOW, allContents);
    assert.ok(detail.includes("網友激推原因"), id + " detail reason");
    assert.ok(detail.indexOf("網友激推原因") < detail.indexOf("應用例句") ||
      detail.includes("social-reason"), id + " reason first screen");
  }
  // big-ticket teaching prices format with thousands separators
  const dm = api.renderDMFormat(catalog, null, BASE, NOW);
  assert.ok(dm.includes("9,500,000,000"), "house price formatted");
  assert.ok(dm.includes("49,990,000"), "car price formatted");
});

test("first Friday edition shipped: 45 entries (25+20 supplement), banner, selector data", () => {
  assert.ok(!html.includes("lessonSelect") && !html.includes("選擇日期教材"),
    "no lesson/date picker: formal editions only");
  assert.ok(!html.includes("진짜 인기 상품") && !html.includes("熱門商品補齊"),
    "no intermediate lesson titles displayed");
  const shipped = JSON.parse(readFileSync(
    new URL("editions/edition-2026-12-18.json", root), "utf8"));
  assert.equal(shipped.entries.length, 45);
  assert.equal(shipped.valid_from, "2026-12-18");
  assert.equal(shipped.valid_until, "2026-12-31");
  assert.deepEqual(plain(api.validateEdition(shipped, registry)),
    { ok: true, errors: [] });
  const selection = api.selectCompleteEntries([shipped], catalog, "2026-12-18", "");
  assert.equal(selection.isFallback, false);
  assert.equal(selection.entries.length, 45);
  const banner = api.renderEditionBanner(selection);
  assert.ok(banner.includes("12/18–12/31 版 · 45件"), banner);
  const dm = api.renderDMFormat(selection.entries, null, BASE, NOW);
  assert.equal((dm.match(/class="pcard"/g) || []).length, 45);
  assert.ok(!html.includes("modeDaily") && !html.includes("每日精選"),
    "no daily DM in viewer");
});

test("new 10 products: ids, categories, hooks, badges, sources, images", () => {
  const NEW10 = {
    "buldak-bokkeummyeon": "라면", "notideu-doneot": "디저트",
    "medikyubeu-buseuteo-peuro": "뷰티 디바이스",
    "taembeorinjeu-peopyum": "향수",
    "jenteulmonseuteo-seongeullaseu": "패션",
    "gaelleoksi-j-peullip": "스마트폰", "seuwichi-2": "게임",
    "jeonggwanjang-hongsamjeong": "건강식품",
    "noseupeiseu-nupsi-paeding": "의류", "daiseun-eoeoraep": "가전" };
  for (const [id, cat] of Object.entries(NEW10)) {
    const entry = catalog.find(e => e.product_id === id);
    assert.ok(entry, id + " in catalog");
    assert.equal(entry.categoryKo, cat, id + " category");
    assert.ok(entry.hook && entry.hook.length >= 8, id + " hook");
    assert.ok(["SNS 화제", "網友激推"].includes(entry.socialBadge), id + " badge");
    const content = api.resolveLearningContent(registry, entry);
    assert.ok(content.social_proof.sources.length >= 2, id + " sources");
    assert.ok(api.REAL_PRODUCT_IMAGES[id], id + " real image");
    assert.ok(existsSync(new URL(entry.image, root)), id + " AI fallback");
  }
});

test("archived snapshots untouched; edition rules unchanged", () => {
  const sha = rel => createHash("sha256")
    .update(readFileSync(new URL(rel, root))).digest("hex");
  assert.equal(sha("lessons/2026/12/2026-12-17/lesson.json"),
    "5b0630049faf4910d0316faad7a36ff307c2eeeaa61c06f9d817078ab5dce0a8");
  assert.equal(sha("lessons/2026/12/2026-12-17/lesson.md"),
    "faec99fff7ab9cba29f6a75ce29bcd40305e974bfff0cf54f8403ff5e6521b4f");
  assert.equal(sha("lessons/2026/12/2026-12-17/manifest.json"),
    "ec56c2d8b61668c013307373ab0394991c0bec969c1581aa5f11af877924d242");
  assert.equal(sha("lessons/2026/12/2026-12-18/lesson.json"),
    "f4be3f3b45201dd3c77cd1ef237ba8c0b4edeedbb176c3a4c1cee9ad1e6c7f47");
  assert.equal(sha("lessons/2026/12/2026-12-18/lesson.md"),
    "b44b36bca0b559c5c54f5c2e33c42e31a306c9ff9dbe94c559cae11e2cfc39fd");
  assert.equal(sha("lessons/2026/12/2026-12-18/manifest.json"),
    "d58df7e68549685f7fdeb4712532b6cc70cc880d2e7a3b400b588ddebdd57826");
  // pre-existing canonical versions unchanged by the expansion
  const versions = Object.fromEntries(Object.values(registry.products)
    .map(r => [r.product_id, r.current_version]));
  assert.equal(versions.gamgyul, "1.0.0+38c9f4734039");
  assert.ok(!versions.jip && !versions.gwaja, "generic withdrawn");
  // a 24-product "edition" is still rejected (25-30 required)
  const bad = api.validateEdition({
    edition_id: "edition-2026-12-18", publish_date: "2026-12-18",
    valid_from: "2026-12-18", valid_until: "2026-12-31",
    theme_ko: "x", theme_zh: "x", product_count: 24,
    entries: catalog.slice(0, 24).map((e, i) => ({ ...plain(e), display_order: i }))
  }, registry);
  assert.equal(bad.ok, false, "24-product edition rejected");
});

test("dialogues: 12 scenarios, varied clerk lines, no stock template", () => {
  assert.equal(Object.keys(api.DIALOGUE_SCENARIOS).length, 12);
  const edition = JSON.parse(readFileSync(
    new URL("editions/edition-2026-12-18.json", root), "utf8"));
  const entries = [...edition.entries]
    .sort((a, b) => a.display_order - b.display_order);
  assert.equal(entries.length, 45);
  const allContents = Object.values(registry.products)
    .map(r => r.versions[r.current_version]);
  const scenarios = [], clerkLines = new Set(), shapes = new Set();
  for (const e of entries) {
    const content = api.resolveLearningContent(registry, e);
    const d = api.buildDialogue(content, e);
    scenarios.push(d.scenario);
    const lesson = api.buildProductLesson(content, e, allContents);
    assert.equal(lesson.dialogue.length, 4, e.product_id);
    assert.deepEqual(plain(lesson.dialogue.map(x => x.speakerZh)),
      ["客人", "店員", "客人", "店員"], e.product_id + " alternates");
    assert.ok(lesson.dialogueNote.length > 0, e.product_id + " note");
    for (const line of lesson.dialogue) {
      assert.ok(line.korean && line.chinese && line.romanization);
      assert.notEqual(line.korean, "네, 여기 있어요.", e.product_id);
      assert.notEqual(line.korean, "네, 감사합니다.", e.product_id);
      if (line.speakerZh === "店員") clerkLines.add(line.korean);
    }
    shapes.add(JSON.stringify(lesson.dialogue.map(
      x => x.korean.replace(content.korean, "{ko}"))));
    // deterministic: same product, same dialogue every time
    assert.deepEqual(plain(api.buildDialogue(content, e)), plain(d));
  }
  assert.ok(new Set(scenarios).size >= 10,
    "scenario variety: " + [...new Set(scenarios)].join(","));
  assert.ok(clerkLines.size >= 30, "clerk line variety: " + clerkLines.size);
  assert.ok(shapes.size >= 25, "script shapes: " + shapes.size);
  let adjacentSame = 0;
  for (let i = 1; i < scenarios.length; i++)
    if (scenarios[i] === scenarios[i - 1]) adjacentSame++;
  assert.ok(adjacentSame <= 2, "adjacent same scenario: " + adjacentSame);
});
