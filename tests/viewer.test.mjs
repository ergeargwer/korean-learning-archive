// Archive Viewer tests: exercise the exact pure-function block shipped in
// docs/index.html against the real archived lesson + manifest.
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
;this.__api = { esc, validatePromotion, imageDecision, cardModel, renderCard,
  renderProductDetail, renderLessonSections, filterLessons, sortLessonsDesc, placeholderHTML };`, ctx);
const api = ctx.__api;

const index = JSON.parse(readFileSync(new URL("index.json", root), "utf8"));
const entry = index.lessons[0];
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
    assert.ok(card.includes(`data-product-id="${p.id}"`), p.id);
  }
});

test("teaching price is labelled and never presented as a promotion", () => {
  for (const p of lesson.products) {
    const card = api.renderCard(p, manifest, BASE, NOW);
    assert.ok(card.includes("教學示範價"), p.id);
    assert.ok(card.includes(Number(p.teachingPrice).toLocaleString("en-US")), p.id);
    assert.ok(!card.includes(Number(p.originalPrice).toLocaleString("en-US")), "originalPrice leaked: " + p.id);
    assert.ok(!/特價|SALE|限時優惠|折扣|%/.test(card), "promo claim leaked: " + p.id);
    // main DM card must not carry learning content (visible text; the
    // data-product-id attribute legitimately equals the romanization slug)
    const visible = card.replace(/data-product-id="[^"]*"/, "");
    assert.ok(!visible.includes(p.romanization), "romanization on card: " + p.id);
    assert.ok(!card.includes(p.description), "description on card: " + p.id);
  }
});

test("unverified images are not embedded; placeholder renders instead", () => {
  for (const p of lesson.products) {
    const d = api.imageDecision(p, manifest);
    assert.equal(d.render, false, p.id);
    const card = api.renderCard(p, manifest, BASE, NOW);
    assert.ok(!card.includes("<img"), "img embedded: " + p.id);
    assert.ok(!card.includes(p.imageSource), "source URL embedded: " + p.id);
    assert.ok(card.includes("圖片待授權"), p.id);
    assert.ok(card.includes(p.imageAlt), "alt text present: " + p.id);
  }
});

test("missing manifest / missing image entry falls back to placeholder", () => {
  const p = lesson.products[0];
  assert.equal(api.imageDecision(p, null).render, false);
  assert.equal(api.imageDecision(p, { media: [] }).render, false);
  assert.ok(api.renderCard(p, null, BASE, NOW).includes("圖片待授權"));
  assert.ok(api.placeholderHTML({ alt: "x", ko: "감귤" }).includes("圖片載入失敗"));
});

test("only manifest-confirmed published assets render as images", () => {
  const p = lesson.products[0];
  const ok = { media: [{ path: p.image, rights_status: "licensed", publication_status: "published" }] };
  assert.equal(api.imageDecision(p, ok).render, true);
  assert.ok(api.renderCard(p, ok, BASE, NOW).includes("<img"));
  const unpublished = { media: [{ path: p.image, rights_status: "licensed", publication_status: "not_published_pending_rights_or_sync" }] };
  assert.equal(api.imageDecision(p, unpublished).render, false);
  const unverified = { media: [{ path: p.image, rights_status: "unverified", publication_status: "published" }] };
  assert.equal(api.imageDecision(p, unverified).render, false);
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
  assert.ok(!card.includes("教學示範價"));
});

test("invalid promotions never render a badge", () => {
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
    const card = api.renderCard(p, manifest, BASE, NOW);
    assert.ok(!card.includes("驗證促銷"), JSON.stringify(promo));
    assert.ok(card.includes("教學示範價"), JSON.stringify(promo));
  }
});

test("promotional sticker claims are suppressed without verified promotion", () => {
  const p = { ...lesson.products[0], sticker: "限時特價 50% 折扣" };
  assert.ok(!api.renderCard(p, manifest, BASE, NOW).includes("限時特價"));
  const ok = { ...p, sticker: "겨울 제철!" };
  assert.ok(api.renderCard(ok, manifest, BASE, NOW).includes("겨울 제철!"));
});

test("product detail preserves full learning content and attribution", () => {
  for (const p of lesson.products) {
    const d = api.renderProductDetail(lesson, p, manifest, BASE, NOW);
    for (const frag of [p.korean, p.chinese, p.romanization, p.pronunciation, p.description,
                        p.sentence.korean, p.sentence.grammar, "教學示範價", "unverified"])
      assert.ok(d.includes(frag), `${p.id} missing ${frag}`);
    assert.ok(d.includes(p.imageSource), "attribution link: " + p.id);
    assert.ok(d.includes('rel="noopener noreferrer"'), p.id);
    assert.ok(!d.includes("<img"), "unverified img in detail: " + p.id);
    for (const w of p.related) assert.ok(d.includes(w.korean), p.id);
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
});

test("archive search and filters work; latest lesson sorts first", () => {
  const fake = [
    { date: "2026-12-17", title: "겨울 장보기", theme: "겨울 장보기", level: "beginner", keywords: ["감귤"] },
    { date: "2027-01-05", title: "봄 장보기", theme: "봄 장보기", level: "beginner", keywords: ["딸기"] }
  ];
  assert.equal(api.sortLessonsDesc(fake)[0].date, "2027-01-05");
  assert.equal(api.filterLessons(fake, { q: "감귤" }).length, 1);
  assert.equal(api.filterLessons(fake, { year: "2027" }).length, 1);
  assert.equal(api.filterLessons(fake, { month: "12" }).length, 1);
  assert.equal(api.filterLessons(fake, { theme: "봄 장보기" }).length, 1);
  assert.equal(api.filterLessons(fake, { level: "beginner" }).length, 2);
  assert.equal(api.filterLessons(fake, { q: "없는것" }).length, 0);
  // real index: search finds the archived lesson
  assert.equal(api.filterLessons(index.lessons, { q: "감귤" }).length, 1);
});

test("dynamic text is escaped", () => {
  const p = { ...lesson.products[0], korean: '<script>alert(1)</script>', chinese: '"><img src=x>' };
  const card = api.renderCard(p, manifest, BASE, NOW);
  assert.ok(!card.includes("<script>alert"));
  assert.ok(!card.includes('"><img'));
  assert.ok(card.includes("&lt;script&gt;"));
});

test("responsive grid breakpoints are present in shipped CSS", () => {
  assert.ok(html.includes("grid-template-columns:repeat(2,minmax(0,1fr))")); // mobile 2-col
  assert.ok(html.includes("@media (max-width:359px)"));                     // tiny -> 1 col
  assert.ok(html.includes("@media (min-width:640px)"));                     // tablet 3-col
  assert.ok(html.includes("@media (min-width:1024px)"));                    // desktop 4-col
  assert.ok(html.includes("aspect-ratio:4/3"));
  assert.ok(html.includes(":focus-visible"));
});
