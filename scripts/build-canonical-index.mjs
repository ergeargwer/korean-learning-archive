// Regenerate canonical/learning-content-index.json deterministically from
// the archived lesson snapshots, using the exact pure functions shipped in
// docs/index.html. Run: node scripts/build-canonical-index.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("docs/index.html", root), "utf8");
const pure = html.split("/*PURE-START*/")[1].split("/*PURE-END*/")[0];
const ctx = {};
vm.createContext(ctx);
vm.runInContext(pure + "\n;this.__api = { canonicalIndexDocument };", ctx);

const index = JSON.parse(readFileSync(new URL("index.json", root), "utf8"));
const lessons = index.lessons.map(e =>
  JSON.parse(readFileSync(new URL(e.lesson_url, root), "utf8")));
const doc = ctx.__api.canonicalIndexDocument(lessons);
mkdirSync(new URL("canonical/", root), { recursive: true });
writeFileSync(new URL("canonical/learning-content-index.json", root),
  JSON.stringify(doc, null, 2) + "\n");
console.log("canonical products:", doc.product_count);
for (const p of doc.products)
  console.log(p.product_id, p.learning_content_id, p.current_version,
    "versions:", Object.keys(p.versions).length);
