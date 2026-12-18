// Catalog expansion tests (2026-12-18 user specs): fill missing product
// images (samgyeopsal/hoppang AI images), add six new product types
// (the store sells everything, houses and cars included), then add
// three snacks + three beauty products. Complete DM fallback goes
// 3 -> 9 -> 15 products before the first biweekly edition
// (2026-12-21); daily special stays <= 3.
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
;this.__api = { buildCanonicalRegistry, buildDailySnapshot,
  buildCompleteCatalog, buildProductLesson, renderDMFormat,
  renderEditionBanner, selectCompleteEntries, imageSources,
  aiImageOverride, validateEdition, sortLessonsDesc };`, ctx);
const api = ctx.__api;
const plain = v => JSON.parse(JSON.stringify(v));
const BASE = "https://raw.githubusercontent.com/ergeargwer/korean-learning-archive/main/";
const NOW = new Date("2026-12-18T15:13:00+08:00");

const index = JSON.parse(readFileSync(new URL("index.json", root), "utf8"));
const lessons = index.lessons.map(e =>
  JSON.parse(readFileSync(new URL(e.lesson_url, root), "utf8")));
const registry = api.buildCanonicalRegistry(lessons);
const catalog = api.buildCompleteCatalog(lessons, registry);
const NEW_IDS = ["jip", "jadongcha", "naengjanggo", "sopa", "undonghwa", "jajeongeo"];
const SNACK_IDS = ["gwaja", "chokollit", "jelli"];
const BEAUTY_IDS = ["ripseutik", "seonkeurim", "maseukeupaek"];
const EXPANSION_IDS = [...NEW_IDS, ...SNACK_IDS, ...BEAUTY_IDS];

test("complete DM fallback shows 15 products incl. snacks + beauty", () => {
  assert.equal(catalog.length, 15);
  const ids = catalog.map(e => e.product_id);
  for (const id of [...EXPANSION_IDS, "gamgyul", "samgyeopsal", "hoppang"])
    assert.ok(ids.includes(id), id);
  const cats = NEW_IDS.map(id =>
    catalog.find(e => e.product_id === id).categoryKo);
  assert.equal(new Set(cats).size, 6, "six distinct categories: " + cats);
  assert.ok(cats.includes("주거") && cats.includes("자동차"),
    "house and car included");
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
  assert.equal(selection.entries.length, 15);
  assert.ok(api.renderEditionBanner(selection).includes("目前 15件"),
    "banner count updated");
  const dm = api.renderDMFormat(selection.entries, null, BASE, NOW);
  assert.ok(dm.includes('data-count="15"'));
  assert.equal((dm.match(/class="pcard"/g) || []).length, 15);
  for (const ko of ["집", "자동차", "냉장고", "소파", "운동화", "자전거",
    "과자", "초콜릿", "젤리", "립스틱", "선크림", "마스크팩"])
    assert.ok(dm.includes(ko), ko);
});

test("backfilled + new products render repo images, never placeholders", () => {
  for (const e of catalog) {
    const srcs = [...api.imageSources(e, BASE)];
    assert.ok(srcs.length >= 1, e.product_id);
    if (e.product_id === "gamgyul") continue; // pre-existing external photo
    assert.ok(srcs[0].startsWith(BASE + "assets/products/"),
      e.product_id + " first src is repo asset: " + srcs[0]);
    const rel = srcs[0].slice(BASE.length);
    assert.ok(existsSync(new URL(rel, root)), "image file exists: " + rel);
  }
  for (const id of ["samgyeopsal", "hoppang", ...EXPANSION_IDS])
    assert.ok(existsSync(new URL("assets/products/" + id + ".jpg", root)), id);
  const dm = api.renderDMFormat(catalog, null, BASE, NOW);
  assert.equal((dm.match(/<img/g) || []).length, 15, "15 imgs");
  assert.ok(!dm.includes('class="placeholder"'), "no placeholder cards");
  // AI override only for the two backfilled products
  assert.equal(api.aiImageOverride({ id: "samgyeopsal" }),
    "assets/products/samgyeopsal.jpg");
  assert.equal(api.aiImageOverride({ id: "gamgyul" }), null);
});

test("each new product: full content, curated lesson, 10-question quiz", () => {
  const allContents = Object.values(registry.products)
    .map(r => r.versions[r.current_version]);
  assert.equal(allContents.length, 15);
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
  }
  // big-ticket teaching prices format with thousands separators
  const dm = api.renderDMFormat(catalog, null, BASE, NOW);
  assert.ok(dm.includes("350,000,000"), "house price formatted");
  assert.ok(dm.includes("29,900,000"), "car price formatted");
});

test("daily special stays <= 3 rotating picks from the newest lesson", () => {
  const newestEntry = api.sortLessonsDesc(index.lessons)[0];
  assert.equal(newestEntry.lesson_id, "love-mart-snacks-beauty-01",
    "same-date tie: later index entry is the newer lesson");
  const newest = lessons.find(l => l.lesson_id === newestEntry.lesson_id);
  const day1 = api.buildDailySnapshot(newest, registry, { date: "2026-12-18" });
  const day2 = api.buildDailySnapshot(newest, registry, { date: "2026-12-19" });
  assert.equal(day1.entries.length, 3);
  assert.equal(day2.entries.length, 3);
  assert.notDeepEqual(plain(day1.entries.map(e => e.product_id)),
    plain(day2.entries.map(e => e.product_id)), "daily picks rotate");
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
  assert.equal(versions.jip, "1.0.0+880a7a7489cc");
  assert.equal(versions.jajeongeo, "1.0.0+fdc883d76ef5");
  // a 15-product "edition" is still rejected (25-30 required)
  const bad = api.validateEdition({
    edition_id: "edition-2026-12-21", publish_date: "2026-12-21",
    valid_from: "2026-12-21", valid_until: "2027-01-03",
    theme_ko: "x", theme_zh: "x", product_count: 15,
    entries: catalog.map((e, i) => ({ ...plain(e), display_order: i }))
  }, registry);
  assert.equal(bad.ok, false, "15-product edition rejected");
});
