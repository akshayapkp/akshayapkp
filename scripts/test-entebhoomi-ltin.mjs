/* Dummy-data logic tests for Ente Bhoomi LTIN Status (2026-12-30).
   Run: node scripts/test-entebhoomi-ltin.mjs */
import assert from "node:assert";
import {
  extractCsrf,
  isValidCaptchaText,
  isValidLtin,
  maskPersonalData,
  normaliseLtin,
  parseEnteBhoomiResult,
} from "../lib/entebhoomi-ltin.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

check("LTIN normalise + validation", () => {
  assert.equal(normaliseLtin(" 2020-abcdef "), "2020ABCDEF");
  assert.equal(isValidLtin("2020ABCDEF"), true);
  assert.equal(isValidLtin("2020ZZZZZZ"), true);
  for (const bad of ["", "ABC", "2020 ABC!", "1/2022/1134", "A".repeat(21)]) {
    assert.equal(isValidLtin(normaliseLtin(bad)), false, bad);
  }
});

check("captcha text validation", () => {
  assert.equal(isValidCaptchaText("aB3xY"), true);
  for (const bad of ["", "ab", "a b c", "a".repeat(11)]) {
    assert.equal(isValidCaptchaText(bad), false, bad);
  }
});

check("csrf extraction (input and meta forms)", () => {
  assert.equal(
    extractCsrf('<input type="hidden" name="_csrf" value="tok123"/>'),
    "tok123"
  );
  assert.equal(extractCsrf('<meta name="_csrf" content="tok456"/>'), "tok456");
  assert.equal(extractCsrf("<html></html>"), "");
});

check("personal data masked", () => {
  const masked = maskPersonalData(
    "Mobile 9876543210, +91 98765 43210, Aadhaar 1234 5678 9012, mail a.b@example.com"
  );
  assert.ok(!masked.includes("98765"), masked);
  assert.ok(!masked.includes("1234"), masked);
  assert.ok(!masked.includes("example.com"), masked);
});

const CHROME = `<header>nav</header><form><input name="ltin"></form>
  <h1>ആപ്ലിക്കേഷൻ സ്റ്റാറ്റസ്</h1><div>LTIN പ്രകാരം തിരയുക</div>
  <div>മൊബൈൽ നമ്പർ ഉപയോഗിച്ച് തിരയുക</div><footer>foot</footer>`;

check("official invalid-LTIN message mapped", () => {
  const result = parseEnteBhoomiResult(
    `${CHROME}<div>ദയവായി സാധുവായ ഒരു എൽ.ടി.ഐ.എൻ നൽകുക.</div>`
  );
  assert.equal(result.kind, "invalid");
});

check("wrong-captcha message mapped", () => {
  const result = parseEnteBhoomiResult(
    `${CHROME}<div>Invalid captcha, please try again</div>`
  );
  assert.equal(result.kind, "captcha");
});

check("bare form page is not a result", () => {
  assert.equal(parseEnteBhoomiResult(CHROME).kind, "not-found");
});

check("result rows + stage lines, personal rows dropped/masked", () => {
  const result = parseEnteBhoomiResult(`${CHROME}
    <div>നിലവിലെ ഘട്ടം: Registration പൂർത്തിയായി</div>
    <table>
      <tr><td>Service</td><td>Pokkuvaravu</td></tr>
      <tr><td>Office</td><td>Village Office</td></tr>
      <tr><td>Mobile</td><td>9876543210</td></tr>
      <tr><td>Remarks</td><td>Call 9876543210</td></tr>
    </table>`);
  assert.equal(result.kind, "found");
  assert.ok(result.message.includes("നിലവിലെ ഘട്ടം"), result.message);
  assert.deepEqual(result.rows[0], ["Service", "Pokkuvaravu"]);
  assert.ok(!JSON.stringify(result).includes("9876543210"));
  assert.ok(!result.rows.some((r) => /mobile/i.test(r[0])));
});

console.log(`\n${passed}/8 passed`);
