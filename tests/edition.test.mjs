// Biweekly Complete DM edition tests （總 DM 雙週版次）.
// Spec (2026-12-18, revised same day): Complete DM updates every two
// weeks on Friday, 25-30 products per edition, anchor Friday
// 2026-12-18, 14-day period. No daily DM.
// Edition snapshots carry display info + canonical references only.
// Run: node --test tests/edition.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("docs/index.html", root), "utf8");
const pure = html.split("/*PURE-START*/")[1].split("/*PURE-END*/")[0];
const ctx = {};
vm.createContext(ctx);
vm.runInContext(pure + `\n;this.__api = { buildCanonicalRegistry,
  buildCompleteCatalog, resolveLearningContent,
  renderCanonicalDetail, renderDMFormat, EDITION_ANCHOR_DATE,
  isFriday, isEditionPublishDate, nextEditionDate, editionPeriod,
  editionPeriodLabel, validateEdition, validateEditionIndex,
  buildEditionSnapshot, resolveCurrentEdition, selectCompleteEntries,
  renderEditionBanner };`, ctx);
const api = ctx.__api;
const plain = v => JSON.parse(JSON.stringify(v));

const index = JSON.parse(readFileSync(new URL("index.json", root), "utf8"));
const entry = index.lessons.find(l => l.lesson_id === "sample-winter-01");
const lesson = JSON.parse(readFileSync(new URL(entry.lesson_url, root), "utf8"));
const manifest = JSON.parse(readFileSync(new URL(entry.manifest_url, root), "utf8"));
const BASE = "https://raw.githubusercontent.com/ergeargwer/korean-learning-archive/main/";
const NOW = new Date("2026-12-18T09:00:00+08:00");

/* Synthetic edition lesson: 28 products cloned from the archived
   gamgyul with unique ids. Test fixture only — never shipped data. */
function syntheticLesson(count, date = "2026-12-18", idPrefix = "prod") {
  const base = lesson.products[0];
  const products = Array.from({ length: count }, (_, i) => ({
    ...JSON.parse(JSON.stringify(base)),
    id: idPrefix + "-" + String(i + 1).padStart(2, "0"),
    romanization: idPrefix + (i + 1),
    korean: "상품" + (i + 1),
    chinese: "商品" + (i + 1),
    image: null, imageSource: null
  }));
  return { ...JSON.parse(JSON.stringify(lesson)),
    lesson_id: "edition-fixture-" + date, lesson_date: date, products };
}
function makeEdition(count = 28, date = "2026-12-18", idPrefix = "prod") {
  const fixture = syntheticLesson(count, date, idPrefix);
  const registry = api.buildCanonicalRegistry([lesson, fixture]);
  const edition = api.buildEditionSnapshot({
    publish_date: date, theme_ko: "겨울 장보기", theme_zh: "冬天逛超市",
    lesson: fixture, registry });
  return { fixture, registry, edition };
}

test("cadence: anchor Friday 2026-12-18, then every 14 days", () => {
  assert.equal(api.EDITION_ANCHOR_DATE, "2026-12-18");
  assert.ok(api.isFriday("2026-12-18"));
  for (const d of ["2026-12-18", "2027-01-01", "2027-01-15", "2027-01-29"])
    assert.ok(api.isEditionPublishDate(d), d);
  assert.ok(!api.isEditionPublishDate("2026-12-25"), "off-cadence Friday rejected");
  assert.ok(!api.isEditionPublishDate("2026-12-21"), "Monday rejected");
  assert.ok(!api.isEditionPublishDate("2026-12-04"), "before anchor rejected");
  assert.equal(api.nextEditionDate("2026-12-17"), "2026-12-18");
  assert.equal(api.nextEditionDate("2026-12-18"), "2026-12-18");
  assert.equal(api.nextEditionDate("2026-12-19"), "2027-01-01");
  assert.deepEqual(plain(api.editionPeriod("2026-12-18")),
    { valid_from: "2026-12-18", valid_until: "2026-12-31" },
    "14-day period Friday to Thursday-after-next");
});

test("28-product fixture edition validates and renders the Complete DM", () => {
  const { edition, registry } = makeEdition(28);
  assert.equal(edition.edition_id, "edition-2026-12-18");
  assert.equal(edition.product_count, 28);
  assert.equal(api.editionPeriodLabel(edition), "12/18–12/31 版 · 28件");
  assert.deepEqual(plain(api.validateEdition(edition, registry)),
    { ok: true, errors: [] });
  const cards = api.renderDMFormat(edition.entries, manifest, BASE, NOW);
  assert.equal((cards.match(/class="pcard"/g) || []).length, 28);
  assert.ok(cards.includes('data-count="28"'));
  const banner = api.renderEditionBanner(
    { edition, entries: edition.entries, isFallback: false, isHistorical: false });
  assert.ok(banner.includes("12/18–12/31 版 · 28件"), banner);
  assert.ok(banner.includes("冬天逛超市"));
  // entries are display + canonical reference only (AC-29 principle)
  for (const e of edition.entries) {
    assert.ok(e.learning_content_id && e.learning_content_version);
    for (const k of ["related", "sentence", "description", "romanization",
      "conversations", "grammar", "audio"])
      assert.ok(!(k in e), e.product_id + " duplicates " + k);
    assert.equal(api.resolveLearningContent(registry, e).product_id, e.product_id);
  }
});

test("product count must be 25-30: 24 and 31 are rejected", () => {
  for (const count of [24, 31]) {
    assert.throws(() => makeEdition(count, "2027-01-01"), /25-30 products, got \d+/,
      count + " products rejected at build time");
    const { edition, registry } = makeEdition(28, "2027-01-01");
    const mutated = plain(edition);
    mutated.entries = count < 28
      ? mutated.entries.slice(0, count)
      : [...mutated.entries,
         ...[29, 30, 31].map(n => ({ ...mutated.entries[0],
           product_id: "extra-" + n, display_order: n - 1 }))];
    mutated.product_count = mutated.entries.length;
    const v = api.validateEdition(mutated, registry);
    assert.equal(v.ok, false, count + " rejected by validator");
    assert.ok(v.errors.some(e => /25-30/.test(e)), v.errors.join("; "));
  }
  for (const count of [25, 30])
    assert.equal(makeEdition(count, "2027-01-01").edition.product_count, count,
      count + " accepted");
  // one-time supplement: edition-2026-12-18 may reach 45 (user
  // 2026-12-19), regular editions may not
  assert.equal(makeEdition(45).edition.product_count, 45,
    "supplemented first edition accepts 45");
  assert.throws(() => makeEdition(46), /25-45 products, got 46/);
  assert.throws(() => makeEdition(45, "2027-01-01"), /25-30 products, got 45/);
});

test("publish date must be a cadence Friday; period must be 14 days", () => {
  const { edition, registry } = makeEdition(28);
  const monday = { ...plain(edition), publish_date: "2026-12-21",
    edition_id: "edition-2026-12-21", valid_from: "2026-12-21",
    valid_until: "2027-01-03" };
  assert.ok(api.validateEdition(monday, registry).errors
    .some(e => /Friday/.test(e)));
  const offCadence = { ...plain(edition), publish_date: "2026-12-25",
    edition_id: "edition-2026-12-25", valid_from: "2026-12-25",
    valid_until: "2027-01-07" };
  assert.ok(api.validateEdition(offCadence, registry).errors
    .some(e => /cadence/.test(e)));
  const shortPeriod = { ...plain(edition), valid_until: "2026-12-24" };
  assert.ok(api.validateEdition(shortPeriod, registry).errors
    .some(e => /14-day/.test(e)));
});

test("duplicate product_id and bad canonical references are rejected", () => {
  const { edition, registry } = makeEdition(28);
  const dup = plain(edition);
  dup.entries[1].product_id = dup.entries[0].product_id;
  assert.ok(api.validateEdition(dup, registry).errors
    .some(e => /duplicate product_id/.test(e)));
  const badVersion = plain(edition);
  badVersion.entries[0].learning_content_version = "9.9.9+nope";
  assert.ok(api.validateEdition(badVersion, registry).errors
    .some(e => /canonical reference invalid/.test(e)));
  const badId = plain(edition);
  badId.entries[0].learning_content_id = "lc-someone-else";
  assert.ok(api.validateEdition(badId, registry).errors
    .some(e => /canonical reference invalid/.test(e)));
  const unknown = plain(edition);
  unknown.entries[0].product_id = "no-such-product";
  assert.ok(api.validateEdition(unknown, registry).errors
    .some(e => /canonical reference invalid/.test(e)));
  const copied = plain(edition);
  copied.entries[0].related = [{ korean: "달다" }];
  assert.ok(api.validateEdition(copied, registry).errors
    .some(e => /duplicates learning content/.test(e)),
    "learning content must not be copied into the edition snapshot");
});

test("no daily DM: viewer ships no daily special or rotation", () => {
  assert.ok(!html.includes("modeDaily"), "no daily mode button");
  assert.ok(!html.includes("buildDailySnapshot"), "no daily snapshot builder");
  assert.ok(!html.includes("每日精選"), "no daily special copy");
  const { registry, edition } = makeEdition(28);
  const shared = edition.entries[0];
  const subset = edition.entries.slice(0, 3);
  const cardOf = h => {
    const start = h.indexOf(`data-product-id="${shared.product_id}"`);
    return h.slice(h.lastIndexOf("<button", start),
      h.indexOf("</button>", start) + 9);
  };
  assert.equal(
    cardOf(api.renderDMFormat(edition.entries, manifest, BASE, NOW)),
    cardOf(api.renderDMFormat(subset, manifest, BASE, NOW)),
    "same card in any collection size");
  const allContents = Object.values(registry.products)
    .map(r => r.versions[r.current_version]);
  const content = api.resolveLearningContent(registry, shared);
  assert.equal(
    api.renderCanonicalDetail(content, shared, manifest, BASE, NOW, allContents),
    api.renderCanonicalDetail(content, { ...shared }, manifest, BASE, NOW, allContents),
    "detail resolves through the one canonical path");
});

test("current edition resolution, historical editions, fallback", () => {
  const first = makeEdition(28, "2026-12-18", "prod").edition;
  const second = makeEdition(26, "2027-01-01", "next").edition;
  const firstJson = JSON.stringify(first);
  const editions = [second, first]; // unordered input
  assert.equal(api.resolveCurrentEdition(editions, "2026-12-17"), null,
    "before first edition: no current edition");
  assert.equal(api.resolveCurrentEdition(editions, "2026-12-18").edition_id,
    "edition-2026-12-18");
  assert.equal(api.resolveCurrentEdition(editions, "2026-12-31").edition_id,
    "edition-2026-12-18", "last day of period");
  assert.equal(api.resolveCurrentEdition(editions, "2027-01-01").edition_id,
    "edition-2027-01-01");
  assert.equal(api.resolveCurrentEdition(editions, "2027-02-01").edition_id,
    "edition-2027-01-01", "late next edition: most recent stays up");
  assert.equal(JSON.stringify(first), firstJson,
    "historical edition snapshot unchanged by newer edition");

  const registry = api.buildCanonicalRegistry([lesson]);
  const catalog = api.buildCompleteCatalog([lesson], registry);
  const fallback = api.selectCompleteEntries([], catalog, "2026-12-17", "");
  assert.equal(fallback.isFallback, true);
  assert.equal(fallback.entries.length, 3, "no edition yet: full catalog fallback");
  assert.ok(!api.renderEditionBanner(fallback).includes("首版"),
    "no pre-first-edition explainer copy");
  const current = api.selectCompleteEntries(editions, catalog, "2027-01-02", "");
  assert.equal(current.edition.edition_id, "edition-2027-01-01");
  assert.equal(current.entries.length, 26);
  const historical = api.selectCompleteEntries(
    editions, catalog, "2027-01-02", "edition-2026-12-18");
  assert.equal(historical.edition.edition_id, "edition-2026-12-18");
  assert.equal(historical.isHistorical, true);
  assert.equal(historical.entries.length, 28, "historical edition reproducible");
  assert.deepEqual(plain(historical.entries.map(e => e.display_order)),
    plain([...historical.entries].sort((a, b) => a.display_order - b.display_order)
      .map(e => e.display_order)), "entries in display_order");
});

test("shipped edition index: first edition 45, second edition 2027-01-01 with 28", () => {
  const shipped = JSON.parse(readFileSync(
    new URL("editions/index.json", root), "utf8"));
  assert.deepEqual(plain(api.validateEditionIndex(shipped)),
    { ok: true, errors: [] });
  assert.equal(shipped.anchor_date, "2026-12-18");
  assert.equal(shipped.publish_weekday, "Friday");
  assert.equal(shipped.editions.length, 2);
  assert.equal(shipped.editions[0].edition_id, "edition-2026-12-18");
  assert.equal(shipped.editions[0].product_count, 45);
  assert.equal(shipped.editions[0].valid_until, "2026-12-31");
  assert.equal(shipped.editions[1].edition_id, "edition-2027-01-01");
  assert.equal(shipped.editions[1].product_count, 28);
  assert.equal(shipped.editions[1].valid_until, "2027-01-14");
  assert.ok(Array.isArray(shipped.editions));
  for (const meta of shipped.editions) {
    const edition = JSON.parse(readFileSync(new URL(meta.edition_url, root), "utf8"));
    assert.equal(edition.edition_id, meta.edition_id);
    assert.equal(edition.product_count, meta.product_count);
    assert.equal(api.validateEdition(edition).ok, true, meta.edition_id);
  }
  const schema = JSON.parse(readFileSync(
    new URL("schemas/edition.schema.json", root), "utf8"));
  assert.equal(schema.properties.entries.minItems, 25);
  assert.equal(schema.properties.entries.maxItems, 45);
  assert.ok(existsSync(new URL("BIWEEKLY_DM_RUNBOOK.md", root)),
    "runbook shipped");
  assert.ok(existsSync(new URL("scripts/build-edition.mjs", root)),
    "build-edition script shipped");
});

test("viewer glue loads editions optionally and never breaks fallback", () => {
  assert.ok(html.includes('fetchJSON(BASE + "editions/index.json")'));
  assert.ok(html.includes("validateEdition(e, registry).ok"),
    "only validated editions are offered");
  assert.ok(html.includes('id="editionSelect"'), "historical edition selector");
  assert.ok(html.includes("selectCompleteEntries(editions, completeCatalog"),
    "complete DM goes through edition selection");
  assert.ok(!html.includes("buildDailySnapshot") && !html.includes("modeDaily"),
    "no daily DM in glue (removed 2026-12-18)");
});

test("edition selector lists formal editions only (no lesson/test entries)", () => {
  const index = JSON.parse(readFileSync(new URL("editions/index.json", root), "utf8"));
  assert.equal(index.editions.length, 2, "two formal editions shipped");
  assert.equal(index.editions[0].edition_id, "edition-2026-12-18");
  assert.equal(index.editions[0].product_count, 45);
  // selector options are built from validated editions, never from lessons
  assert.ok(html.includes("[...editions].reverse().map(e =>"),
    "options from editions only");
  assert.ok(!html.includes("lessonSelect") && !html.includes("選擇日期教材"),
    "no lesson/date picker");
  for (const marker of ["진짜 인기 상품", "熱門商品補齊", "真實熱門商品"])
    assert.ok(!html.includes(marker), "intermediate title gone: " + marker);
});
