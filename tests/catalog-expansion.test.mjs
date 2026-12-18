// Catalog expansion tests (2026-12-18 user spec): fill missing product
// images (samgyeopsal/hoppang AI images) and add six new product types
// to the Complete DM — the store sells everything, houses and cars
// included. Complete DM fallback goes 3 -> 9 products before the first
// biweekly edition (2026-12-21); daily special stays <= 3.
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
  aiImageOverride, validateEdition };`, ctx);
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

test("complete DM fallback shows 9 products incl. six new types", () => {
  assert.equal(catalog.length, 9);
  const ids = catalog.map(e => e.product_id);
  for (const id of [...NEW_IDS, "gamgyul", "samgyeopsal", "hoppang"])
    assert.ok(ids.includes(id), id);
  const cats = NEW_IDS.map(id =>
    catalog.find(e => e.product_id === id).categoryKo);
  assert.equal(new Set(cats).size, 6, "six distinct categories: " + cats);
  assert.ok(cats.includes("주거") && cats.includes("자동차"),
    "house and car included");
  const selection = api.selectCompleteEntries([], catalog, "2026-12-18", "");
  assert.equal(selection.isFallback, true);
  assert.equal(selection.entries.length, 9);
  assert.ok(api.renderEditionBanner(selection).includes("目前 9件"),
    "banner count updated");
  const dm = api.renderDMFormat(selection.entries, null, BASE, NOW);
  assert.ok(dm.includes('data-count="9"'));
  assert.equal((dm.match(/class="pcard"/g) || []).length, 9);
  for (const ko of ["집", "자동차", "냉장고", "소파", "운동화", "자전거"])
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
  for (const id of ["samgyeopsal", "hoppang", ...NEW_IDS])
    assert.ok(existsSync(new URL("assets/products/" + id + ".jpg", root)), id);
  const dm = api.renderDMFormat(catalog, null, BASE, NOW);
  assert.equal((dm.match(/<img/g) || []).length, 9, "9 imgs");
  assert.ok(!dm.includes('class="placeholder"'), "no placeholder cards");
  // AI override only for the two backfilled products
  assert.equal(api.aiImageOverride({ id: "samgyeopsal" }),
    "assets/products/samgyeopsal.jpg");
  assert.equal(api.aiImageOverride({ id: "gamgyul" }), null);
});

test("each new product: full content, curated lesson, 10-question quiz", () => {
  const allContents = Object.values(registry.products)
    .map(r => r.versions[r.current_version]);
  assert.equal(allContents.length, 9);
  for (const id of NEW_IDS) {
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
  const newest = [...lessons].sort((a, b) =>
    String(b.lesson_date).localeCompare(String(a.lesson_date)))[0];
  assert.equal(newest.lesson_id, "love-mart-everything-01");
  const day1 = api.buildDailySnapshot(newest, registry, { date: "2026-12-18" });
  const day2 = api.buildDailySnapshot(newest, registry, { date: "2026-12-19" });
  assert.equal(day1.entries.length, 3);
  assert.equal(day2.entries.length, 3);
  assert.notDeepEqual(plain(day1.entries.map(e => e.product_id)),
    plain(day2.entries.map(e => e.product_id)), "daily picks rotate");
});

test("archived 2026-12-17 snapshot untouched; edition rules unchanged", () => {
  const sha = rel => createHash("sha256")
    .update(readFileSync(new URL(rel, root))).digest("hex");
  assert.equal(sha("lessons/2026/12/2026-12-17/lesson.json"),
    "5b0630049faf4910d0316faad7a36ff307c2eeeaa61c06f9d817078ab5dce0a8");
  assert.equal(sha("lessons/2026/12/2026-12-17/lesson.md"),
    "faec99fff7ab9cba29f6a75ce29bcd40305e974bfff0cf54f8403ff5e6521b4f");
  assert.equal(sha("lessons/2026/12/2026-12-17/manifest.json"),
    "ec56c2d8b61668c013307373ab0394991c0bec969c1581aa5f11af877924d242");
  // a 9-product "edition" is still rejected (25-30 required)
  const bad = api.validateEdition({
    edition_id: "edition-2026-12-21", publish_date: "2026-12-21",
    valid_from: "2026-12-21", valid_until: "2027-01-03",
    theme_ko: "x", theme_zh: "x", product_count: 9,
    entries: catalog.map((e, i) => ({ ...plain(e), display_order: i }))
  }, registry);
  assert.equal(bad.ok, false, "9-product edition rejected");
});
