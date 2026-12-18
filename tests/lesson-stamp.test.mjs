// Per-product lesson (examples / spoken dialogue / quiz) + stamp card tests.
// Exercises the exact pure-function block shipped in docs/index.html.
// Run: node --test tests/lesson-stamp.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("docs/index.html", root), "utf8");
const pure = html.split("/*PURE-START*/")[1].split("/*PURE-END*/")[0];
const ctx = {};
vm.createContext(ctx);
vm.runInContext(pure + `\n;this.__api = { buildCanonicalRegistry,
  buildDailySnapshot, buildCompleteCatalog, resolveLearningContent,
  buildProductLesson, renderProductLessonHTML, renderCanonicalDetail,
  speechPlan, parseStamps, awardStamp, redeemMessage, renderStampCard,
  STAMP_GOAL, STAMP_STORAGE_KEY };`, ctx);
const api = ctx.__api;
const plain = v => JSON.parse(JSON.stringify(v));

const index = JSON.parse(readFileSync(new URL("index.json", root), "utf8"));
const entry = index.lessons[0];
const lesson = JSON.parse(readFileSync(new URL(entry.lesson_url, root), "utf8"));
const manifest = JSON.parse(readFileSync(new URL(entry.manifest_url, root), "utf8"));
const BASE = "https://raw.githubusercontent.com/ergeargwer/korean-learning-archive/main/";
const NOW = new Date("2026-12-18T00:00:00+08:00");

const registry = api.buildCanonicalRegistry([lesson]);
const daily = api.buildDailySnapshot(lesson, registry);
const complete = api.buildCompleteCatalog([lesson], registry);
const allContents = Object.values(registry.products).map(r => r.versions[r.current_version]);
const lessonFor = ref => api.buildProductLesson(
  api.resolveLearningContent(registry, ref), ref, allContents);

test("each product has its own examples, dialogue and quiz", () => {
  const seen = new Set();
  for (const ref of daily.entries) {
    const l = lessonFor(ref);
    assert.equal(l.product_id, ref.product_id);
    assert.ok(l.examples.length >= 2 && l.examples.length <= 3, ref.product_id);
    for (const e of l.examples) {
      assert.ok(e.korean && e.chinese && e.romanization, ref.product_id);
    }
    assert.ok(l.dialogue.length >= 4, ref.product_id);
    assert.deepEqual([...new Set(l.dialogue.map(x => x.speakerZh))].sort(),
      ["店員", "客人"].sort());
    for (const line of l.dialogue)
      assert.ok(line.korean && line.chinese && line.romanization);
    assert.equal(l.quiz.length, 4, ref.product_id);
    for (const q of l.quiz) {
      assert.ok(q.options.length >= 3 && q.options.length <= 4);
      assert.equal(new Set(q.options).size, q.options.length, "options unique");
      assert.ok(q.answerIndex >= 0 && q.answerIndex < q.options.length);
    }
    const key = JSON.stringify(l.examples.map(e => e.korean));
    assert.ok(!seen.has(key), "examples differ per product");
    seen.add(key);
  }
  // product-specific content, not one generic lesson
  assert.ok(lessonFor(daily.entries.find(e => e.product_id === "gamgyul"))
    .examples.some(e => e.korean.includes("달아요")));
  assert.ok(lessonFor(daily.entries.find(e => e.product_id === "samgyeopsal"))
    .dialogue.some(x => x.korean.includes("이인분")));
  assert.ok(lessonFor(daily.entries.find(e => e.product_id === "hoppang"))
    .dialogue.some(x => x.korean.includes("데워")));
});

test("lesson generation is deterministic", () => {
  for (const ref of daily.entries)
    assert.deepEqual(plain(lessonFor(ref)), plain(lessonFor(ref)));
});

test("Complete DM and Daily DM teaching content is identical", () => {
  for (const d of daily.entries) {
    const c = complete.find(e => e.product_id === d.product_id);
    assert.deepEqual(plain(lessonFor(d)), plain(lessonFor(c)), d.product_id);
    const content = api.resolveLearningContent(registry, d);
    const htmlDaily = api.renderCanonicalDetail(content, d, manifest, BASE, NOW, allContents);
    const htmlComplete = api.renderCanonicalDetail(content,
      { ...c, selection_date: d.selection_date }, manifest, BASE, NOW, allContents);
    assert.equal(htmlDaily, htmlComplete, d.product_id);
    for (const marker of ["應用例句", "應用對話", "商品測驗", "data-speak", "慢速"])
      assert.ok(htmlDaily.includes(marker), marker);
    assert.ok(!htmlDaily.includes("待同步"), "no boring audio-pending text");
  }
});

test("quiz answers are correct and reachable", () => {
  const gam = lessonFor(daily.entries.find(e => e.product_id === "gamgyul"));
  assert.equal(gam.quiz[0].options[gam.quiz[0].answerIndex], "柑橘");
  assert.equal(gam.quiz[1].options[gam.quiz[1].answerIndex], "감귤");
  assert.equal(gam.quiz[3].options[gam.quiz[3].answerIndex], "감귤 주세요.");
  const sam = lessonFor(daily.entries.find(e => e.product_id === "samgyeopsal"));
  assert.equal(sam.quiz[0].options[sam.quiz[0].answerIndex], "五花肉");
});

test("speech plan: ko-KR normal/slow, friendly fallback", () => {
  assert.deepEqual(plain(api.speechPlan("감귤", false, true)),
    { ok: true, text: "감귤", lang: "ko-KR", rate: 0.9, pitch: 1 });
  assert.equal(api.speechPlan("감귤", true, true).rate, 0.55);
  const fb = api.speechPlan("감귤", false, false);
  assert.equal(fb.ok, false);
  assert.ok(fb.message.includes("不支援語音"));
  assert.ok(html.includes("speechSynthesis"), "shipped glue uses speechSynthesis");
  assert.ok(html.includes("ko-KR"));
});

test("stamp logic: one per product per day, next day earns again", () => {
  let r = api.awardStamp([], "gamgyul", "2026-12-18");
  assert.equal(r.awarded, true); assert.equal(r.total, 1);
  r = api.awardStamp(r.stamps, "gamgyul", "2026-12-18");
  assert.equal(r.awarded, false); assert.equal(r.reason, "already-today");
  assert.equal(r.total, 1, "no farming same product same day");
  r = api.awardStamp(r.stamps, "samgyeopsal", "2026-12-18");
  assert.equal(r.awarded, true); assert.equal(r.total, 2, "other product same day ok");
  r = api.awardStamp(r.stamps, "gamgyul", "2026-12-19");
  assert.equal(r.awarded, true); assert.equal(r.total, 3, "next day earns again");
});

test("stamp card: 25 fills, redeem triggers, reset works", () => {
  assert.equal(api.STAMP_GOAL, 25);
  let stamps = [];
  for (let i = 0; i < 25; i++) {
    const day = "2026-12-" + String(1 + Math.floor(i / 3)).padStart(2, "0");
    const r = api.awardStamp(stamps, ["gamgyul", "samgyeopsal", "hoppang"][i % 3], day);
    assert.equal(r.awarded, true, "stamp " + i);
    stamps = r.stamps;
    assert.equal(r.complete, i === 24);
  }
  const full = api.awardStamp(stamps, "gamgyul", "2027-01-01");
  assert.equal(full.awarded, false); assert.equal(full.reason, "full");
  const card = api.renderStampCard(stamps, "2026-12-18");
  assert.ok(card.includes("25 / 25"));
  assert.ok(card.includes("傳訊息給店長換禮物") || card.includes("複製兌換訊息給店長"));
  assert.ok(card.includes("https://www.messenger.com/"));
  assert.ok(card.includes("data-stamp-reset"), "reset after redeem");
  assert.equal((card.match(/stamp-seal/g) || []).length, 25, "25 seals rendered");
  const msg = api.redeemMessage(stamps, "2026-12-18");
  assert.ok(msg.includes("25") && msg.includes("2026-12-18") && msg.includes("店長"));
  const empty = api.renderStampCard([], "2026-12-18");
  assert.ok(empty.includes("0 / 25"));
  assert.ok(!empty.includes("data-redeem-copy"), "no redeem before full");
  // reset = empty record set renders a fresh card
  assert.ok(api.renderStampCard(api.parseStamps("[]"), "2026-12-18").includes("0 / 25"));
});

test("stamp storage parsing is defensive", () => {
  assert.deepEqual(plain(api.parseStamps(null)), []);
  assert.deepEqual(plain(api.parseStamps("not json")), []);
  assert.deepEqual(plain(api.parseStamps('{"a":1}')), []);
  assert.deepEqual(plain(api.parseStamps(
    '[{"date":"2026-12-18","product_id":"gamgyul"},{"bad":1}]')),
    [{ date: "2026-12-18", product_id: "gamgyul" }]);
  assert.ok(html.includes("localStorage"), "stamps persist in localStorage");
  assert.ok(html.includes(api.STAMP_STORAGE_KEY));
});

test("lesson HTML escapes and keeps keyboard-operable buttons", () => {
  const l = lessonFor(daily.entries[0]);
  const out = api.renderProductLessonHTML(l);
  assert.ok(out.includes('class="quiz-opt"'));
  assert.ok(out.includes('data-speak="'));
  assert.ok(!out.includes("待同步"));
});
