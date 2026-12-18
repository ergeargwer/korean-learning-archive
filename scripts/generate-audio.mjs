// Pre-generate Korean speech audio for every data-speak string the
// viewer can render for the current catalog + all published editions.
//
// Why: speechSynthesis is unreliable in Messenger's in-app browser
// (silent failures on iOS/WKWebView). The viewer therefore plays
// pre-generated mp3s first and only falls back to speechSynthesis.
//
// Usage:
//   node scripts/generate-audio.mjs           # generate missing + inject map
//   node scripts/generate-audio.mjs --check   # verify coverage only (CI/runbook)
//
// Requires edge-tts + websockets in a venv (default
// ~/workspace/venvs/edge-tts, override with EDGE_TTS_PYTHON):
//   python3 -m venv ~/workspace/venvs/edge-tts
//   ~/workspace/venvs/edge-tts/bin/pip install edge-tts websockets
//
// Outputs:
//   assets/audio/<sha256(text)[:16]>.mp3   (one file per unique text)
//   assets/audio/speech-map.json           (text -> file, voice)
//   docs/index.html SPEECH_AUDIO_MAP block (injected between markers)
import { readFileSync, writeFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

export const SPEECH_VOICE = "ko-KR-SunHiNeural";
const root = new URL("../", import.meta.url);

export function speechFileName(text) {
  return createHash("sha256").update(String(text), "utf8")
    .digest("hex").slice(0, 16) + ".mp3";
}

function loadViewerApi(html) {
  const pure = html.split("/*PURE-START*/")[1].split("/*PURE-END*/")[0];
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(pure + `
;this.__api = { buildCanonicalRegistry, buildCompleteCatalog,
  selectCompleteEntries, resolveLearningContent, renderCanonicalDetail,
  buildProductLesson, renderQuizReviewHTML, scoreQuiz, koreanSpeechText,
  SPEECH_AUDIO_MAP };`, ctx);
  return ctx.__api;
}

const unescapeAttr = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

export function extractSpeakTexts(html) {
  return [...html.matchAll(/data-speak="([^"]*)"/g)]
    .map(m => unescapeAttr(m[1])).filter(Boolean);
}

/* Every Korean string a play button can carry: product names, examples,
   dialogue, practical sentences, related words, quiz prompts/options and
   quiz-review buttons, for every entry in every published edition plus
   the complete catalog. Rendered through the viewer's own pure
   functions so collection can never drift from what ships. */
export function collectSpeechTexts(base = root) {
  const html = readFileSync(new URL("docs/index.html", base), "utf8");
  const api = loadViewerApi(html);
  const index = JSON.parse(readFileSync(new URL("index.json", base), "utf8"));
  const lessons = index.lessons.map(e =>
    JSON.parse(readFileSync(new URL(e.lesson_url, base), "utf8")));
  const registry = api.buildCanonicalRegistry(lessons);
  const catalog = api.buildCompleteCatalog(lessons, registry);
  const allContents = Object.values(registry.products)
    .map(r => r.versions[r.current_version]);

  let editions = [];
  try {
    const edIndex = JSON.parse(
      readFileSync(new URL("editions/index.json", base), "utf8"));
    editions = (edIndex.editions || []).map(meta =>
      JSON.parse(readFileSync(new URL(meta.edition_url, base), "utf8")));
  } catch { editions = []; }

  const entries = [...catalog, ...editions.flatMap(e => e.entries || [])];
  const seen = new Set();
  const texts = new Set();
  for (const entry of entries) {
    if (seen.has(entry.product_id)) continue;
    seen.add(entry.product_id);
    const content = api.resolveLearningContent(registry, entry);
    const detail = api.renderCanonicalDetail(
      content, entry, null,
      "https://raw.githubusercontent.com/ergeargwer/korean-learning-archive/main/",
      new Date("2026-12-18T00:00:00+08:00"), allContents);
    for (const t of extractSpeakTexts(detail)) texts.add(t);
    // Quiz review buttons depend on the learner's answers; enumerate the
    // full superset (every prompt/option Korean segment).
    const lesson = api.buildProductLesson(content, entry, allContents);
    for (const q of lesson.quiz) {
      if (q.speak) texts.add(q.speak);
      for (const s of q.optionSpeak || []) if (s) texts.add(s);
      for (const o of q.options) {
        const ko = api.koreanSpeechText(o);
        if (ko) texts.add(ko);
      }
    }
    const review = api.renderQuizReviewHTML(lesson,
      api.scoreQuiz(lesson.quiz, lesson.quiz.map(q => q.answerIndex)));
    for (const t of extractSpeakTexts(review)) texts.add(t);
  }
  return [...texts].sort();
}

export function buildSpeechMap(texts) {
  const map = {};
  for (const t of [...texts].sort()) map[t] = speechFileName(t);
  return map;
}

function injectMap(html, map) {
  const block = "/*SPEECH-MAP-START*/\n" +
    "const SPEECH_AUDIO_MAP = " + JSON.stringify(map, null, 1) + ";\n" +
    "/*SPEECH-MAP-END*/";
  if (!html.includes("/*SPEECH-MAP-START*/"))
    throw new Error("SPEECH-MAP markers missing in docs/index.html");
  return html.replace(
    /\/\*SPEECH-MAP-START\*\/[\s\S]*?\/\*SPEECH-MAP-END\*\//, block);
}

function findPython() {
  const candidates = [
    process.env.EDGE_TTS_PYTHON,
    homedir() + "/workspace/venvs/edge-tts/bin/python",
    "python3"
  ].filter(Boolean);
  return candidates.find(c => c === "python3" || existsSync(c));
}

async function synthesize(jobs) {
  const python = findPython();
  const helper = fileURLToPath(new URL("edge_tts_synth.py", import.meta.url));
  const child = spawn(python, [helper, SPEECH_VOICE, "8"],
    { stdio: ["pipe", "inherit", "inherit"] });
  child.stdin.end(jobs.map(j => JSON.stringify(j)).join("\n") + "\n");
  const code = await new Promise(res => child.on("close", res));
  if (code !== 0) throw new Error("edge_tts_synth exited " + code);
}

async function main() {
  const checkOnly = process.argv.includes("--check");
  const texts = collectSpeechTexts();
  const map = buildSpeechMap(texts);
  const audioDir = new URL("assets/audio/", root);
  mkdirSync(audioDir, { recursive: true });
  const missing = texts.filter(t => {
    const f = new URL(map[t], audioDir);
    return !existsSync(f) || statSync(f).size === 0;
  });
  console.log(`speech texts: ${texts.length}, missing audio: ${missing.length}`);
  if (checkOnly) {
    const html = readFileSync(new URL("docs/index.html", root), "utf8");
    const api = loadViewerApi(html);
    const notInMap = texts.filter(t => api.SPEECH_AUDIO_MAP[t] !== map[t]);
    if (missing.length || notInMap.length) {
      console.error("coverage FAIL", { missing: missing.length, notInMap });
      process.exit(1);
    }
    console.log("coverage OK: every data-speak text has audio + map entry");
    return;
  }
  if (missing.length) {
    await synthesize(missing.map(t => ({
      text: t, out: fileURLToPath(new URL(map[t], audioDir)) })));
  }
  writeFileSync(new URL("speech-map.json", audioDir),
    JSON.stringify({ voice: SPEECH_VOICE, count: texts.length, files: map },
      null, 1) + "\n");
  const htmlPath = new URL("docs/index.html", root);
  writeFileSync(htmlPath, injectMap(readFileSync(htmlPath, "utf8"), map));
  const totalBytes = texts.reduce((n, t) =>
    n + statSync(new URL(map[t], audioDir)).size, 0);
  console.log(`done: ${texts.length} files, ${(totalBytes / 1048576).toFixed(2)} MiB`);
}

if (process.argv[1] &&
    fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(e => { console.error(e); process.exit(1); });
}
