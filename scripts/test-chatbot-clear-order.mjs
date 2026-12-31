/* Dummy tests for chatbot clear/order/greeting rules (2026-12-31).
   Run: node scripts/test-chatbot-clear-order.mjs
   Owner direction: no suggestion chips, greeting first open only,
   Clear Chat empties everything incl. persistence, chronological
   question -> answer order with newest at the bottom. */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  appendMessage,
  clearedMessages,
  messagesOnOpen,
  parseSavedMessages,
  persistedMessages,
  shouldShowGreeting,
} from "../lib/staff-assistant/chat-state.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

const greeting = { id: "greeting", role: "assistant", text: "നമസ്കാരം!" };
const q1 = { id: "u-1", role: "user", text: "ഇന്നത്തെ report" };
const a1 = { id: "a-1", role: "assistant", text: "Report answer" };
const q2 = { id: "u-2", role: "user", text: "PDF open ആക്കൂ" };
const a2 = { id: "a-2", role: "assistant", text: "PDF Editor തുറക്കുന്നു…", choices: [] };

check("greeting only on first open with empty history", () => {
  assert.equal(shouldShowGreeting([], false), true);
  assert.deepEqual(messagesOnOpen([], false, greeting), [greeting]);
  // Reopen in same session: no greeting again.
  assert.equal(shouldShowGreeting([], true), false);
  assert.deepEqual(messagesOnOpen([], true, greeting), []);
  // Existing history: shown as-is, no greeting prepended.
  assert.deepEqual(messagesOnOpen([q1, a1], false, greeting), [q1, a1]);
});

check("clear empties everything and greeting does not return", () => {
  const afterClear = clearedMessages();
  assert.deepEqual(afterClear, []);
  // Clear sets the session greeted flag, so reopening stays empty.
  assert.deepEqual(messagesOnOpen(afterClear, true, greeting), []);
  // Nothing persisted after clear -> reload cannot resurrect history.
  assert.deepEqual(persistedMessages(afterClear), []);
  assert.deepEqual(parseSavedMessages(null), []);
  assert.deepEqual(parseSavedMessages("[]"), []);
});

check("greeting is never persisted as history", () => {
  assert.deepEqual(persistedMessages([greeting]), []);
  assert.deepEqual(persistedMessages([greeting, q1, a1]), [q1, a1]);
});

check("chronological order: question directly followed by answer", () => {
  let msgs = messagesOnOpen([], false, greeting);
  msgs = appendMessage(msgs, q1);
  msgs = appendMessage(msgs, a1);
  msgs = appendMessage(msgs, q2);
  msgs = appendMessage(msgs, a2);
  assert.deepEqual(msgs.map((m) => m.id), ["greeting", "u-1", "a-1", "u-2", "a-2"]);
  // Persisted + reloaded history keeps the same order.
  const reloaded = parseSavedMessages(JSON.stringify(persistedMessages(msgs)));
  assert.deepEqual(reloaded.map((m) => m.id), ["u-1", "a-1", "u-2", "a-2"]);
});

check("malformed saved history is a fresh chat", () => {
  assert.deepEqual(parseSavedMessages("not json"), []);
  assert.deepEqual(parseSavedMessages('{"x":1}'), []);
  assert.deepEqual(parseSavedMessages('[{"id":1},{"id":"u","role":"user","text":"hi"}]'), [
    { id: "u", role: "user", text: "hi" },
  ]);
});

check("no suggestion chips rendered in the panel source", () => {
  const src = readFileSync(
    new URL("../app/dashboard/components/StaffAssistant.tsx", import.meta.url),
    "utf8",
  );
  assert.ok(!src.includes("QUICK_CHIPS"), "QUICK_CHIPS must be gone");
  for (const chip of ["ഇന്നത്തെ report", "Ration card പുതുക്കാൻ", "PAN card fee എത്ര?"]) {
    assert.ok(!src.includes(chip), `suggestion chip still present: ${chip}`);
  }
  // Ambiguous-command choice chips (answers) must keep working.
  assert.ok(src.includes("msg.choices"), "choice chips must remain");
  // Clear must empty, not reset to greeting.
  assert.ok(src.includes("clearedMessages"), "clear uses clearedMessages");
  assert.ok(!src.includes("setMessages([GREETING])"), "clear must not restore greeting");
});

console.log(`\n${passed} checks passed`);
