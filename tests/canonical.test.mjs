// Canonical Learning Content Consistency tests (Phase 3 mandatory
// requirement, AC-25~AC-33). Exercises the exact pure-function block
// shipped in docs/index.html against the real archived lesson, plus a
// synthetic second lesson to prove cross-lesson identity, version
// revision and historical snapshot reproducibility.
// Run: node --test tests/canonical.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("docs/index.html", root), "utf8");
const pure = html.split("/*PURE-START*/")[1].split("/*PURE-END*/")[0];
const ctx = {};
vm.createContext(ctx);
vm.runInContext(pure + `\n;this.__api = { canonicalProductId,
  canonicalLearningContentId, extractLearningContent, learningContentVersion,
  buildCanonicalRegistry, buildDailySnapshot, buildCompleteCatalog,
  resolveLearningContent, reviseLearningContent, canonicalIndexDocument,
  renderCanonicalDetail, renderEntrySections, renderDMFormat, renderCard };`, ctx);
const api = ctx.__api;
// Objects built inside the vm have a foreign prototype; normalize for deepEqual.
const plain = v => JSON.parse(JSON.stringify(v));

const index = JSON.parse(readFileSync(new URL("index.json", root), "utf8"));
const entry = index.lessons.find(l => l.lesson_id === "sample-winter-01");
const lesson = JSON.parse(readFileSync(new URL(entry.lesson_url, root), "utf8"));
const manifest = JSON.parse(readFileSync(new URL(entry.manifest_url, root), "utf8"));
const BASE = "https://raw.githubusercontent.com/ergeargwer/korean-learning-archive/main/";
const NOW = new Date("2026-12-18T00:00:00+08:00");

const registry = api.buildCanonicalRegistry([lesson]);
const daily = api.buildDailySnapshot(lesson, registry);
const complete = api.buildCompleteCatalog([lesson], registry);

test("AC-25: every product has a stable product_id", () => {
  for (const p of lesson.products) {
    assert.equal(api.canonicalProductId(p), p.id);
    // deterministic: same input, same id; cross-lesson occurrence, same id
    assert.equal(api.canonicalProductId({ ...p }), p.id);
    assert.ok(registry.products[p.id], p.id);
  }
  assert.throws(() => api.canonicalProductId({}), /no stable id/);
});

test("AC-26: every product has one canonical learning_content_id", () => {
  for (const p of lesson.products) {
    const rec = registry.products[p.id];
    assert.equal(rec.learning_content_id, "lc-" + p.id);
    assert.equal(api.canonicalLearningContentId(p.id), rec.learning_content_id);
    const versions = Object.values(rec.versions);
    assert.ok(versions.length >= 1);
    for (const v of versions) assert.equal(v.learning_content_id, rec.learning_content_id);
  }
  const ids = Object.values(registry.products).map(r => r.learning_content_id);
  assert.equal(new Set(ids).size, ids.length, "content ids unique per product");
});

test("AC-27/28: Complete DM and Daily Special DM resolve to same content id + version", () => {
  assert.equal(daily.entries.length, lesson.products.length);
  assert.equal(complete.length, lesson.products.length);
  for (const d of daily.entries) {
    const c = complete.find(e => e.product_id === d.product_id);
    assert.ok(c, d.product_id);
    assert.equal(c.learning_content_id, d.learning_content_id, d.product_id);
    assert.equal(c.learning_content_version, d.learning_content_version, d.product_id);
    const fromDaily = api.resolveLearningContent(registry, d);
    const fromComplete = api.resolveLearningContent(registry, c);
    assert.equal(fromDaily, fromComplete, "same canonical object: " + d.product_id);
    assert.equal(fromDaily.learning_content_version, d.learning_content_version);
  }
});

test("AC-33: learning sections identical across both entry points (exact, not visual)", () => {
  for (const d of daily.entries) {
    const c = complete.find(e => e.product_id === d.product_id);
    const a = api.resolveLearningContent(registry, d);
    const b = api.resolveLearningContent(registry, c);
    for (const field of ["related_vocabulary", "related_words", "conversations",
      "grammar", "pronunciation_notes", "audio_references", "example_sentences",
      "korean", "romanization", "chinese_traditional", "level", "publication_status"])
      assert.deepEqual(plain(a[field]), plain(b[field]), d.product_id + "." + field);
    // rendered detail bytes identical from either entry point
    const htmlDaily = api.renderCanonicalDetail(a, d, manifest, BASE, NOW);
    const htmlComplete = api.renderCanonicalDetail(b, { ...c, selection_date: d.selection_date }, manifest, BASE, NOW);
    assert.equal(htmlDaily, htmlComplete, d.product_id);
    assert.ok(htmlDaily.includes("product_id " + d.product_id));
    assert.ok(htmlDaily.includes("learning_content_id " + d.learning_content_id));
    assert.ok(htmlDaily.includes("version " + d.learning_content_version));
  }
});

test("AC-29: daily snapshot carries display info + reference only, no duplicated learning content", () => {
  const forbidden = ["vocabulary", "related_vocabulary", "related_words", "conversations",
    "grammar", "pronunciation", "pronunciation_notes", "sentence", "example_sentences",
    "audio", "audio_references", "description", "romanization", "learning_content"];
  for (const e of daily.entries) {
    for (const k of forbidden) assert.ok(!(k in e), e.product_id + " duplicates " + k);
    for (const k of ["product_id", "korean", "chinese", "image", "price", "unit",
      "categoryKo", "categoryZh", "sticker", "display_order", "selection_date",
      "learning_content_id", "learning_content_version"])
      assert.ok(k in e, e.product_id + " missing display field " + k);
  }
  assert.equal(daily.selection_date, lesson.lesson_date);
  // building a daily snapshot does not create new content versions
  const before = JSON.stringify(Object.values(registry.products).map(r => Object.keys(r.versions)));
  api.buildDailySnapshot(lesson, registry);
  const after = JSON.stringify(Object.values(registry.products).map(r => Object.keys(r.versions)));
  assert.equal(before, after);
});

test("canonical content supports all required fields from real archive data", () => {
  for (const p of lesson.products) {
    const c = api.resolveLearningContent(registry,
      daily.entries.find(e => e.product_id === p.id));
    assert.equal(c.korean, p.korean);
    assert.equal(c.romanization, p.romanization);
    assert.equal(c.chinese_traditional, p.chinese);
    assert.ok(c.pronunciation_notes.length >= 1, p.id);
    assert.ok(c.related_vocabulary.length >= 1, p.id);
    assert.ok(c.conversations.length >= 1, p.id);
    assert.equal(c.example_sentences[0].korean, p.sentence.korean);
    assert.ok(c.grammar.length >= 1, p.id + " grammar by product_id");
    assert.ok(c.audio_references.includes(p.audio), p.id);
    assert.equal(c.level, lesson.level);
    assert.equal(c.publication_status, "published");
    assert.ok(c.learning_content_version.startsWith(lesson.content_version + "+"));
  }
});

test("cards from both DMs carry the three identifiers for resolution", () => {
  for (const entries of [daily.entries, complete]) {
    const htmlCards = api.renderEntrySections(entries, manifest, BASE, NOW);
    for (const e of entries) {
      assert.ok(htmlCards.includes(`data-product-id="${e.product_id}"`));
      assert.ok(htmlCards.includes(`data-learning-content-id="${e.learning_content_id}"`));
      assert.ok(htmlCards.includes(`data-learning-content-version="${e.learning_content_version}"`));
      assert.ok(!htmlCards.includes("data-entry-point"),
        "card markup carries no entry-point marker: format is entry-point-independent");
    }
  }
  assert.ok(html.includes('id="modeDaily"') && html.includes('id="modeComplete"'),
    "Complete/Daily toggle shipped");
  assert.ok(html.includes("resolveLearningContent(registry, ref)"),
    "single resolution path in DOM glue");
});

test("AC-30/31: revision creates new version, historical snapshot stays reproducible", () => {
  // Synthetic later lesson: same product, revised description/grammar.
  const lesson2 = JSON.parse(JSON.stringify(lesson));
  lesson2.lesson_id = "sample-winter-02";
  lesson2.lesson_date = "2026-12-18";
  lesson2.content_version = "1.1.0";
  lesson2.products = [JSON.parse(JSON.stringify(lesson.products[0]))];
  lesson2.products[0].description = "修訂版說明：濟州柑橘產季更新。";
  lesson2.products[0].teachingPrice = 8500;

  const reg2 = api.buildCanonicalRegistry([lesson, lesson2]);
  const rec = reg2.products.gamgyul;
  const versions = Object.keys(rec.versions);
  assert.equal(versions.length, 2, "old + new version preserved");
  assert.equal(rec.learning_content_id, "lc-gamgyul", "same canonical id across lessons");
  assert.deepEqual(plain(rec.source_lessons.map(s => s.lesson_id)),
    ["sample-winter-01", "sample-winter-02"]);

  // Historical daily snapshot (created from lesson 1) still resolves the
  // version it recorded, unchanged by the later revision.
  const reg1 = api.buildCanonicalRegistry([lesson]);
  const historical = api.buildDailySnapshot(lesson, reg1).entries
    .find(e => e.product_id === "gamgyul");
  const resolvedHistorical = api.resolveLearningContent(reg2, historical);
  assert.equal(resolvedHistorical.learning_content_version, historical.learning_content_version);
  assert.equal(resolvedHistorical.description, lesson.products[0].description);

  // Current Daily (lesson 2) and Complete agree on the new published version.
  const daily2 = api.buildDailySnapshot(lesson2, reg2).entries[0];
  const complete2 = api.buildCompleteCatalog([lesson, lesson2], reg2)
    .find(e => e.product_id === "gamgyul");
  assert.equal(daily2.learning_content_version, complete2.learning_content_version);
  assert.equal(daily2.learning_content_version, rec.current_version);
  assert.notEqual(daily2.learning_content_version, historical.learning_content_version);
  assert.equal(api.resolveLearningContent(reg2, daily2).description,
    "修訂版說明：濟州柑橘產季更新。");
  assert.equal(daily2.price, 8500, "daily display price may change without touching content identity");
});

test("AC-30: reviseLearningContent adds a version without destroying history", () => {
  const reg = api.buildCanonicalRegistry([lesson]);
  const rec = reg.products.hoppang;
  const oldVersion = rec.current_version;
  const old = api.resolveLearningContent(reg, { product_id: "hoppang" });
  api.reviseLearningContent(reg, "hoppang",
    { ...old, description: "新版說明" }, "1.1.0+manualrev01");
  assert.equal(rec.current_version, "1.1.0+manualrev01");
  assert.equal(api.resolveLearningContent(reg,
    { product_id: "hoppang", learning_content_version: oldVersion }).description,
    old.description, "historical version intact");
  assert.throws(() => api.reviseLearningContent(reg, "hoppang", old, oldVersion),
    /already exists/);
});

test("resolution rejects mismatched id / unknown version instead of silent fallback", () => {
  assert.throws(() => api.resolveLearningContent(registry,
    { product_id: "gamgyul", learning_content_id: "lc-hoppang" }), /mismatch/);
  assert.throws(() => api.resolveLearningContent(registry,
    { product_id: "gamgyul", learning_content_version: "9.9.9+nope" }), /unknown/);
  assert.throws(() => api.resolveLearningContent(registry,
    { product_id: "nope" }), /unknown product_id/);
});

test("identical content across lessons yields identical version (no phantom revision)", () => {
  const lessonCopy = JSON.parse(JSON.stringify(lesson));
  lessonCopy.lesson_id = "sample-winter-01-copy";
  lessonCopy.lesson_date = "2026-12-19";
  const reg = api.buildCanonicalRegistry([lesson, lessonCopy]);
  for (const p of lesson.products)
    assert.equal(Object.keys(reg.products[p.id].versions).length, 1, p.id);
});

test("AC-32: shipped canonical index file matches deterministic regeneration", () => {
  const shipped = JSON.parse(readFileSync(
    new URL("canonical/learning-content-index.json", root), "utf8"));
  const allLessons = index.lessons.map(e =>
    JSON.parse(readFileSync(new URL(e.lesson_url, root), "utf8")));
  const regenerated = plain(api.canonicalIndexDocument(allLessons));
  assert.deepEqual(shipped, regenerated);
  assert.equal(shipped.product_count,
    new Set(allLessons.flatMap(l => l.products.map(p => p.id))).size);
  for (const p of shipped.products) {
    assert.ok(p.product_id && p.learning_content_id && p.current_version);
    assert.ok(p.versions[p.current_version], p.product_id);
  }
});

/* ── DM format consistency （總 DM 與各天促銷 DM 同一格式） ──
   Complete Product DM and every day's Daily Special DM must use exactly
   the same DM format; only the product collection may differ. */
const cardOf = (htmlCards, productId) => {
  const m = htmlCards.match(new RegExp(
    `<button type="button" class="pcard" data-product-id="${productId}"[\\s\\S]*?</button>`));
  assert.ok(m, "card present: " + productId);
  return m[0];
};

test("DM format: same product card is byte-identical in Complete DM and Daily Special DM", () => {
  const dailyHtml = api.renderDMFormat(daily.entries, manifest, BASE, NOW);
  const completeHtml = api.renderDMFormat(complete, manifest, BASE, NOW);
  for (const d of daily.entries)
    assert.equal(cardOf(completeHtml, d.product_id), cardOf(dailyHtml, d.product_id),
      d.product_id + " card markup identical across entry points");
  // identical wrapper format; only data-count (collection size) may differ
  const wrapper = h => h.replace(/data-count="\d+"/, 'data-count="N"')
    .replace(/<button[\s\S]*?<\/button>/g, "<card/>");
  assert.equal(wrapper(completeHtml).replace(/<card\/>/g, ""),
               wrapper(dailyHtml).replace(/<card\/>/g, ""));
  for (const h of [dailyHtml, completeHtml]) {
    assert.ok(h.includes('class="dm-grid dm-grid--fill"'));
    assert.ok(!h.includes("cat-head"), "no category section heads in either DM");
    assert.ok(!h.includes("data-entry-point"));
  }
});

test("DM format: card format does not change with collection size or order", () => {
  // A large Complete catalog (products repeated across categories) and a
  // one-product Daily DM: the shared product's card must not change format
  // (no section-head layout branch, category color not position-dependent).
  const big = [];
  for (let i = 0; i < 4; i++)
    for (const e of complete) big.push({ ...e, product_id: e.product_id + "-" + i });
  const bigHtml = api.renderDMFormat(big, manifest, BASE, NOW);
  assert.ok(!bigHtml.includes("cat-head"), "large catalog keeps card-bar format");
  assert.equal((bigHtml.match(/class="pcard"/g) || []).length, 12);
  const single = api.renderDMFormat([daily.entries[1]], manifest, BASE, NOW);
  const inDaily = cardOf(api.renderDMFormat(daily.entries, manifest, BASE, NOW),
    daily.entries[1].product_id);
  assert.equal(cardOf(single, daily.entries[1].product_id), inDaily,
    "same card alone in a daily DM as among the day's products");
  // reversed collection order: category color and card bytes unchanged
  const reversed = api.renderDMFormat([...daily.entries].reverse(), manifest, BASE, NOW);
  const dailyHtml = api.renderDMFormat(daily.entries, manifest, BASE, NOW);
  for (const d of daily.entries)
    assert.equal(cardOf(reversed, d.product_id), cardOf(dailyHtml, d.product_id),
      d.product_id + " card unchanged by collection order");
});

test("DM format: both entry points ship through the one renderDMFormat path", () => {
  assert.ok(html.includes("renderEntrySections(entries, currentManifest, BASE)"),
    "DOM glue renders both modes via renderEntrySections");
  assert.ok(html.includes("function renderDMFormat("), "single format function shipped");
  assert.equal((html.match(/class="dm-grid/g) || []).length, 1,
    "exactly one DM grid markup site in shipped code");
  assert.equal((html.match(/class="pcard"/g) || []).length, 1,
    "exactly one product-card markup site in shipped code");
});
