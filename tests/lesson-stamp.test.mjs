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
  buildCompleteCatalog, resolveLearningContent,
  buildProductLesson, renderProductLessonHTML, renderCanonicalDetail,
  speechPlan, parseStamps, awardStamp, redeemMessage, renderStampCard,
  stampCount, stampProgressText, stampButtonLabel,
  koreanSpeechText, scoreQuiz, submitQuiz, renderQuizReviewHTML,
  QUIZ_QUESTION_COUNT, QUIZ_POINTS_PER_QUESTION, QUIZ_PASS_SCORE,
  STAMP_GOAL, STAMP_STORAGE_KEY };`, ctx);
const api = ctx.__api;
const plain = v => JSON.parse(JSON.stringify(v));

const index = JSON.parse(readFileSync(new URL("index.json", root), "utf8"));
const entry = index.lessons.find(l => l.lesson_id === "sample-winter-01");
const lesson = JSON.parse(readFileSync(new URL(entry.lesson_url, root), "utf8"));
const manifest = JSON.parse(readFileSync(new URL(entry.manifest_url, root), "utf8"));
const BASE = "https://raw.githubusercontent.com/ergeargwer/korean-learning-archive/main/";
const NOW = new Date("2026-12-18T00:00:00+08:00");

const registry = api.buildCanonicalRegistry([lesson]);
const daily = { entries: api.buildCompleteCatalog([lesson], registry) };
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
    assert.equal(l.quiz.length, 10, ref.product_id + " exactly 10 questions");
    assert.equal(new Set(l.quiz.map(q => q.prompt)).size, 10,
      ref.product_id + " prompts unique");
    for (const q of l.quiz) {
      assert.equal(q.options.length, 4, q.prompt);
      assert.equal(new Set(q.options).size, q.options.length, "options unique");
      assert.ok(q.answerIndex >= 0 && q.answerIndex < q.options.length);
      // every Korean prompt/option carries its speech text
      assert.equal(q.speak, api.koreanSpeechText(q.prompt), q.prompt);
      q.options.forEach((o, oi) =>
        assert.equal(q.optionSpeak[oi], api.koreanSpeechText(o), o));
    }
    const key = JSON.stringify(l.examples.map(e => e.korean));
    assert.ok(!seen.has(key), "examples differ per product");
    seen.add(key);
  }
  // product-specific content, not one generic lesson
  assert.ok(lessonFor(daily.entries.find(e => e.product_id === "gamgyul"))
    .examples.some(e => e.korean.includes("달아요")));
  // dialogues are scenario scripts mentioning the product, not the old
  // identical four-line template
  for (const ref of daily.entries) {
    const l = lessonFor(ref);
    assert.ok(l.dialogue.some(x => x.korean.includes(
      api.resolveLearningContent(registry, ref).korean)), ref.product_id);
    assert.ok(!l.dialogue.some(x => x.korean === "네, 여기 있어요." ||
      x.korean === "네, 감사합니다."), ref.product_id + " no stock lines");
  }
});

test("lesson generation is deterministic", () => {
  for (const ref of daily.entries)
    assert.deepEqual(plain(lessonFor(ref)), plain(lessonFor(ref)));
});

test("Complete DM teaching content is canonical-identical", () => {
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
  assert.equal(gam.quiz[9].options[gam.quiz[9].answerIndex], "감귤 주세요.");
  assert.equal(gam.quiz[2].options[gam.quiz[2].answerIndex], "甜");
  assert.equal(gam.quiz[6].options[gam.quiz[6].answerIndex], "柑橘很甜。");
  assert.equal(gam.quiz[7].options[gam.quiz[7].answerIndex], "이 감귤 시지 않아요?");
  const hop = lessonFor(daily.entries.find(e => e.product_id === "hoppang"));
  // dialogue quiz answer is the Chinese of a real dialogue line
  assert.ok(hop.dialogue.some(x =>
    x.chinese === hop.quiz[8].options[hop.quiz[8].answerIndex]));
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

test("quiz scoring: 10x10, stamp only at a perfect 100", () => {
  assert.equal(api.QUIZ_QUESTION_COUNT, 10);
  assert.equal(api.QUIZ_POINTS_PER_QUESTION, 10);
  assert.equal(api.QUIZ_PASS_SCORE, 100);
  const l = lessonFor(daily.entries.find(e => e.product_id === "gamgyul"));
  const allRight = l.quiz.map(q => q.answerIndex);
  const perfect = api.scoreQuiz(l.quiz, allRight);
  assert.equal(perfect.score, 100); assert.equal(perfect.passed, true);
  assert.equal(perfect.correctCount, 10); assert.equal(perfect.complete, true);
  // 9/10 = 90: no stamp, stamps untouched
  const nine = [...allRight];
  nine[0] = (nine[0] + 1) % l.quiz[0].options.length;
  const g90 = api.scoreQuiz(l.quiz, nine);
  assert.equal(g90.score, 90); assert.equal(g90.passed, false);
  const sub90 = api.submitQuiz(l.quiz, nine, [], "gamgyul", "2026-12-18");
  assert.equal(sub90.awarded, false); assert.equal(sub90.reason, "not-perfect");
  assert.deepEqual(plain(sub90.stamps), [], "90 points earns no stamp");
  // incomplete: cannot submit for a stamp
  const partial = [...allRight]; partial[9] = null;
  const subPartial = api.submitQuiz(l.quiz, partial, [], "gamgyul", "2026-12-18");
  assert.equal(subPartial.complete, false);
  assert.equal(subPartial.awarded, false); assert.equal(subPartial.reason, "incomplete");
  // 10/10 = 100: stamp awarded, same-day rule still applies
  const sub100 = api.submitQuiz(l.quiz, allRight, [], "gamgyul", "2026-12-18");
  assert.equal(sub100.awarded, true); assert.equal(sub100.totalStamps, 1);
  const again = api.submitQuiz(l.quiz, allRight, sub100.stamps, "gamgyul", "2026-12-18");
  assert.equal(again.awarded, false); assert.equal(again.reason, "already-today");
  assert.equal(again.totalStamps, 1);
});

test("fallback product (no related words/examples) still gets 10 questions", () => {
  const l = api.buildProductLesson(
    { product_id: "testfruit", korean: "사과", chinese_traditional: "蘋果",
      romanization: "sagwa", related_words: [], example_sentences: [],
      conversations: [] }, {}, []);
  assert.equal(l.quiz.length, 10);
  assert.equal(new Set(l.quiz.map(q => q.prompt)).size, 10, "prompts unique");
  for (const q of l.quiz) {
    assert.equal(q.options.length, 4, q.prompt);
    assert.equal(new Set(q.options).size, 4, "options unique: " + q.prompt);
    assert.ok(q.answerIndex >= 0 && q.answerIndex < 4);
  }
  const sel = l.quiz.map(q => q.answerIndex);
  assert.equal(api.scoreQuiz(l.quiz, sel).score, 100);
});

test("every Korean prompt and option renders a data-speak play button", () => {
  for (const ref of daily.entries) {
    const l = lessonFor(ref);
    const out = api.renderProductLessonHTML(l);
    const quizHtml = out.split('id="productQuiz"')[1];
    assert.ok(quizHtml.includes("10 題") && quizHtml.includes("每題 10 分"));
    assert.ok(quizHtml.includes("100 分才可以蓋章"));
    assert.ok(quizHtml.includes("交卷計分"), "submit flow present");
    assert.ok(!quizHtml.includes("全部答對"), "old copy removed");
    assert.ok(!quizHtml.includes("答錯可以再選"), "old copy removed");
    assert.equal((quizHtml.match(/quiz-opt-wrap/g) || []).length, 40,
      ref.product_id + " 10x4 options");
    let expectedSpeak = 0;
    for (const q of l.quiz) {
      if (q.speak) {
        expectedSpeak += 2; // play + slow on the prompt
        assert.ok(quizHtml.includes(`data-speak="${q.speak}"`),
          "prompt speak: " + q.prompt);
      }
      q.optionSpeak.forEach((sp, oi) => {
        if (sp) {
          expectedSpeak += 1;
          assert.ok(quizHtml.includes(`data-speak="${sp}"`),
            "option speak: " + q.options[oi]);
        }
      });
    }
    assert.equal((quizHtml.match(/data-speak=/g) || []).length, expectedSpeak,
      ref.product_id + " speak buttons cover all Korean in quiz");
    // play buttons are siblings of the select button, never nested in it
    assert.ok(!/<button[^>]*class="quiz-opt"[^>]*>[^<]*<button/.test(quizHtml),
      "no nested buttons");
  }
  assert.ok(html.includes("再測一次"), "retake flow shipped");
  assert.ok(html.includes("未滿"), "below-100 no-stamp copy shipped");
});

test("review shows score, correct answers and their play buttons", () => {
  const l = lessonFor(daily.entries.find(e => e.product_id === "gamgyul"));
  const sel = l.quiz.map(q => q.answerIndex);
  sel[1] = (sel[1] + 1) % l.quiz[1].options.length; // miss a Korean-answer Q
  const grading = api.scoreQuiz(l.quiz, sel);
  const review = api.renderQuizReviewHTML(l, grading);
  assert.ok(review.includes("90 / 100"));
  assert.ok(review.includes("正解：감귤"), "correct answer shown");
  assert.ok(review.includes('data-speak="감귤"'),
    "Korean correct answer has play button");
  assert.ok(review.includes("❌") && review.includes("✅"));
});

test("lesson HTML escapes and keeps keyboard-operable buttons", () => {
  const l = lessonFor(daily.entries[0]);
  const out = api.renderProductLessonHTML(l);
  assert.ok(out.includes('class="quiz-opt"'));
  assert.ok(out.includes('data-speak="'));
  assert.ok(!out.includes("待同步"));
});

test("stamp progress label: 0/25, 3/25, 25/25, capped", () => {
  const mk = n => Array.from({ length: n },
    (_, i) => ({ date: "2026-12-18", product_id: "p" + i }));
  assert.equal(api.stampCount([]), 0);
  assert.equal(api.stampProgressText([]), "0/25");
  assert.equal(api.stampProgressText(mk(3)), "3/25");
  assert.equal(api.stampProgressText(mk(25)), "25/25");
  assert.equal(api.stampProgressText(mk(30)), "25/25", "never over goal");
  assert.equal(api.stampButtonLabel(mk(3)), "도장 集點卡 3/25");
  assert.equal(api.stampButtonLabel(null), "도장 集點卡 0/25");
});

test("masthead stamp button + standalone modal, no inline card", () => {
  // header button with live-progress count
  assert.ok(html.includes('id="stampOpenBtn"'), "masthead button shipped");
  assert.ok(html.includes('class="stamp-open-btn"'));
  assert.ok(html.includes('aria-haspopup="dialog"'));
  assert.ok(html.includes('aria-controls="stampModal"'));
  assert.ok(html.includes('id="stampBtnCount"'), "progress count element");
  assert.ok(html.includes("도장") && html.includes("集點卡"));
  // button sits inside the masthead, after the banner image
  const masthead = html.split('<header class="masthead">')[1].split("</header>")[0];
  assert.ok(masthead.indexOf("masthead-banner") <
    masthead.indexOf("stampOpenBtn"), "button overlays the masthead");
  // modal shell: hidden by default, dialog semantics, close button, body
  assert.ok(/id="stampModal" hidden/.test(html), "modal hidden by default");
  assert.ok(html.includes('role="dialog"') && html.includes('aria-modal="true"'));
  assert.ok(html.includes('aria-labelledby="stampModalTitle"'));
  assert.ok(html.includes('id="stampModalClose"'));
  assert.ok(html.includes('aria-label="關閉集點卡"'));
  assert.ok(html.includes('id="stampModalBody"'), "card container in modal");
  // inline cards removed everywhere
  assert.ok(!html.includes("stampHome"), "home inline card removed");
  assert.ok(!html.includes("stampDetail"), "detail inline card removed");
  assert.ok(!html.includes("renderStampCards"), "old inline renderer gone");
  for (const ref of daily.entries) {
    const content = api.resolveLearningContent(registry, ref);
    const detail = api.renderCanonicalDetail(content, ref, manifest, BASE, NOW, allContents);
    assert.ok(!detail.includes("stamp-card"), "detail has no inline stamp card");
    assert.ok(!detail.includes("stamp-grid"), "detail has no inline stamp grid");
  }
  // modal behaviour glue: open/close, backdrop, Esc, focus return, no scroll
  for (const marker of ["function openStampModal", "function closeStampModal",
    "stampModalReturnFocus", "modal-open", '"Escape"',
    "e.target === modal", "updateStampUI"])
    assert.ok(html.includes(marker), marker);
  assert.ok(html.includes("stampProgressText(stamps)"),
    "button progress refreshes from stored stamps");
  // storage key unchanged so existing stamps survive the redesign
  assert.equal(api.STAMP_STORAGE_KEY, "love-mart-stamps-v1");
});

test("perfect-score result offers 查看集點卡, below-100 does not", () => {
  assert.ok(html.includes('id="stampViewBtn"'));
  assert.ok(html.includes("查看集點卡"));
  const finish = html.split("function finishQuiz")[1].split("function openEntry")[0];
  const failBranch = finish.split("if (!grading.passed)")[1].split("return;")[0];
  assert.ok(!failBranch.includes("stampViewBtn"),
    "no stamp-card button below 100");
  assert.ok(finish.includes("openStampModal(e.currentTarget)"),
    "button opens the modal");
});
