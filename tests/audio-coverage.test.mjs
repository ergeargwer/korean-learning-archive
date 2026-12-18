// Speech audio coverage (2026-12-18 user report: play buttons silent in
// Messenger's in-app browser). Every data-speak string the viewer can
// render for the catalog + published editions must have a pre-generated
// mp3 in assets/audio/ and an entry in the viewer's SPEECH_AUDIO_MAP.
// Run: node --test tests/audio-coverage.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import vm from "node:vm";
import {
  collectSpeechTexts, buildSpeechMap, speechFileName, SPEECH_VOICE
} from "../scripts/generate-audio.mjs";

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("docs/index.html", root), "utf8");
const pure = html.split("/*PURE-START*/")[1].split("/*PURE-END*/")[0];
const ctx = {};
vm.createContext(ctx);
vm.runInContext(pure + "\n;this.__api = { SPEECH_AUDIO_MAP, speechAudioFile };", ctx);
const api = ctx.__api;

const texts = collectSpeechTexts(root);
const expected = buildSpeechMap(texts);

test("every rendered data-speak text has a pre-generated mp3", () => {
  assert.ok(texts.length >= 250, "collected texts: " + texts.length);
  for (const t of texts) {
    const file = expected[t];
    assert.equal(file, speechFileName(t), t);
    const path = new URL("assets/audio/" + file, root);
    assert.ok(existsSync(path), "missing audio for: " + t);
    assert.ok(statSync(path).size > 0, "empty audio for: " + t);
    const head = readFileSync(path).subarray(0, 3);
    const isMp3 = head.toString("latin1") === "ID3" ||
      (head[0] === 0xff && (head[1] & 0xe0) === 0xe0);
    assert.ok(isMp3, "not an mp3: " + t + " -> " + file);
  }
});

test("viewer SPEECH_AUDIO_MAP covers every collected text exactly", () => {
  for (const t of texts)
    assert.equal(api.SPEECH_AUDIO_MAP[t], expected[t], t);
  for (const t of texts)
    assert.equal(api.speechAudioFile(t), expected[t], t);
  assert.equal(api.speechAudioFile("없는 문장입니다"), null);
});

test("speech-map.json agrees with the viewer map and voice", () => {
  const map = JSON.parse(
    readFileSync(new URL("assets/audio/speech-map.json", root), "utf8"));
  assert.equal(map.voice, SPEECH_VOICE);
  assert.equal(map.count, texts.length);
  assert.deepEqual(map.files, expected);
});

test("playback chain: mp3 first, synthesis fallback, visible failure", () => {
  for (const marker of ["speechAudioFile(text)", "new Audio(",
    "assets/audio/", "playbackRate", "preservesPitch",
    "speakWithSynthesis", "voiceschanged", "currentUtterance",
    "showSpeechToast", ".speak-btn.playing", "wasPlayingThis"])
    assert.ok(html.includes(marker), "missing playback marker: " + marker);
  // quiz option play buttons must never select an answer
  assert.ok(html.includes('if (e.target.closest("[data-speak]")) return;'));
});
