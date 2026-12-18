// Build one biweekly Complete DM edition snapshot from an archived
// lesson (the canonical content source) and register it in
// editions/index.json. Uses the exact pure functions shipped in
// docs/index.html, so validation here is validation in the viewer.
//
// Usage:
//   node scripts/build-edition.mjs --lesson <lesson_id> \
//     --theme-ko "겨울 장보기" --theme-zh "冬天逛超市" [--date YYYY-MM-DD]
//   node scripts/build-edition.mjs --catalog --date YYYY-MM-DD \
//     --theme-ko "겨울 장보기" --theme-zh "冬天逛超市"
//
// --date defaults to the lesson_date and must be a biweekly publish
// Friday (anchor 2026-12-18, every 14 days). The lesson (or, with
// --catalog, the complete catalog across archived lessons) must
// contain 25-30 products. An existing edition file is immutable: re-running
// with identical output is a no-op, different output is refused.
// See BIWEEKLY_DM_RUNBOOK.md.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const key = process.argv[i].replace(/^--/, "");
  if (key === "catalog") { args.catalog = true; continue; }
  args[key] = process.argv[++i];
}
if ((!args.lesson && !("catalog" in args)) || !args["theme-ko"] || !args["theme-zh"]) {
  console.error("usage: node scripts/build-edition.mjs (--lesson <lesson_id> | --catalog) " +
    "--theme-ko <韓文主題> --theme-zh <繁中主題> [--date YYYY-MM-DD]");
  process.exit(2);
}

const html = readFileSync(new URL("docs/index.html", root), "utf8");
const pure = html.split("/*PURE-START*/")[1].split("/*PURE-END*/")[0];
const ctx = {};
vm.createContext(ctx);
vm.runInContext(pure + `\n;this.__api = { buildCanonicalRegistry,
  buildEditionSnapshot, buildCompleteCatalog, validateEdition, validateEditionIndex,
  editionPeriodLabel };`, ctx);
const api = ctx.__api;

const index = JSON.parse(readFileSync(new URL("index.json", root), "utf8"));
const lessons = index.lessons.map(e =>
  JSON.parse(readFileSync(new URL(e.lesson_url, root), "utf8")));
const lesson = args.lesson
  ? lessons.find(l => l.lesson_id === args.lesson) : null;
if (args.lesson && !lesson) {
  console.error("lesson_id not in index.json: " + args.lesson);
  process.exit(1);
}
const publishDate = args.date || (lesson && lesson.lesson_date);
const registry = api.buildCanonicalRegistry(lessons);

// Throws with every validation error when invalid: nothing is written.
const edition = api.buildEditionSnapshot(args.catalog ? {
  publish_date: publishDate,
  theme_ko: args["theme-ko"],
  theme_zh: args["theme-zh"],
  entries: api.buildCompleteCatalog(lessons, registry),
  source_lesson_id: "catalog-" + publishDate,
  registry
} : {
  publish_date: publishDate,
  theme_ko: args["theme-ko"],
  theme_zh: args["theme-zh"],
  lesson, registry
});
const editionJson = JSON.stringify(edition, null, 2) + "\n";
const editionRel = "editions/" + edition.edition_id + ".json";
mkdirSync(new URL("editions/", root), { recursive: true });
const editionPath = new URL(editionRel, root);
if (existsSync(editionPath)) {
  if (readFileSync(editionPath, "utf8") !== editionJson) {
    console.error(editionRel + " already exists with different content; " +
      "published editions are immutable, refusing to overwrite.");
    process.exit(1);
  }
  console.log(editionRel + " already published, identical; keeping it.");
} else {
  writeFileSync(editionPath, editionJson);
  console.log("wrote " + editionRel);
}

const indexPath = new URL("editions/index.json", root);
const editionIndex = existsSync(indexPath)
  ? JSON.parse(readFileSync(indexPath, "utf8"))
  : { schema_version: "1.0.0", kind: "biweekly-edition-index",
      anchor_date: "2026-12-18", cadence_days: 14,
      publish_weekday: "Friday", min_products: 25, max_products: 30,
      editions: [] };
const meta = {
  edition_id: edition.edition_id,
  publish_date: edition.publish_date,
  valid_from: edition.valid_from,
  valid_until: edition.valid_until,
  theme_ko: edition.theme_ko,
  theme_zh: edition.theme_zh,
  product_count: edition.product_count,
  source_lesson_id: edition.source_lesson_id,
  edition_url: editionRel
};
const existing = editionIndex.editions.find(e => e.edition_id === meta.edition_id);
if (existing && JSON.stringify(existing) !== JSON.stringify(meta)) {
  console.error("editions/index.json already lists " + meta.edition_id +
    " with different metadata; refusing to rewrite history.");
  process.exit(1);
}
if (!existing) editionIndex.editions.push(meta);
editionIndex.editions.sort((a, b) =>
  String(a.publish_date).localeCompare(String(b.publish_date)));
const check = api.validateEditionIndex(editionIndex);
if (!check.ok) {
  console.error("invalid edition index: " + check.errors.join("; "));
  process.exit(1);
}
writeFileSync(indexPath, JSON.stringify(editionIndex, null, 2) + "\n");
console.log("edition " + edition.edition_id + " (" +
  api.editionPeriodLabel(edition) + ") registered in editions/index.json");
