/* Dummy-data tests for Translator / Smart Text Assistant (2026-12-30).
   Run: node scripts/test-translator.mjs
   Pure helpers only — no real MyMemory / AI calls, no keys. */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  AI_UNAVAILABLE_MESSAGE,
  buildAiPrompt,
  friendlyAiError,
  localGrammarFix,
  parseGeminiText,
} from "../app/api/text-assistant/textAssistantCore.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

check("letter prompt keeps facts, invents nothing", () => {
  const p = buildAiPrompt("letter", "Dummy request for a certificate copy.");
  assert.match(p, /application\/letter/);
  assert.match(p, /do not invent/);
  assert.match(p, /Dummy request for a certificate copy\./);
});

check("polite prompt is a customer WhatsApp message", () => {
  const p = buildAiPrompt("polite", "Come tomorrow.");
  assert.match(p, /WhatsApp/);
  assert.match(p, /do not add new information/);
});

check("existing actions still build prompts", () => {
  for (const a of ["grammar", "improve", "formal", "simple", "explain", "summarize"]) {
    assert.ok(buildAiPrompt(a, "Dummy text.").includes("Dummy text."), a);
  }
});

check("route accepts letter + polite and keeps translator AI key", () => {
  const route = readFileSync(new URL("../app/api/text-assistant/route.ts", import.meta.url), "utf8");
  assert.match(route, /"letter", "polite"/);
  assert.match(route, /generateTextAi\("translator"/);
  assert.match(route, /AI_UNAVAILABLE_MESSAGE/);
});

check("local grammar fallback is honest and number-safe", () => {
  assert.equal(localGrammarFix("teh amount is 1,500.50 on 29-12-2026"), "the amount is 1,500.50 on 29-12-2026");
});

check("friendly errors never leak provider detail", () => {
  assert.match(friendlyAiError(429, "quota"), /limit reached/);
  assert.equal(friendlyAiError(500, "secret provider detail"), AI_UNAVAILABLE_MESSAGE);
});

check("parseGeminiText extracts dummy reply", () => {
  assert.equal(parseGeminiText({ candidates: [{ content: { parts: [{ text: "Dummy" }] } }] }), "Dummy");
  assert.equal(parseGeminiText(null), "");
});

console.log(`\n${passed} translator checks passed`);
