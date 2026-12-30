/* Dummy-fixture tests for PEARL EC status parser (2026-12-30).
   Run: node scripts/test-ec-status.mjs
   Fixtures are invented from the official page's public JS structure
   (Mesg:<html>, DownloadEC(), notSigned) — no real transaction data. */
import assert from "node:assert";
import {
  parsePearlEcResult,
  ecDownloadPath,
  isPdfBytes,
} from "../lib/ec-status.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

check("generated + DownloadEC button: full text, download captured, button label stripped", () => {
  const r = parsePearlEcResult(
    `Mesg:<div>Encumbrance Certificate <b>Generated</b> for the application. ` +
      `<input type="button" value="Download" onclick="DownloadEC()"></div>`
  );
  assert.equal(r.kind, "result");
  assert.equal(r.stage, "generated");
  assert.equal(
    r.message,
    "Encumbrance Certificate Generated for the application."
  );
  assert.equal(r.downloadAvailable, true);
  assert.equal(r.downloadPath, "office-copy");
});

check("issued signed + viewofficecopy link captured same-origin", () => {
  const r = parsePearlEcResult(
    `Mesg:Certificate Issued. <a href="viewofficecopy.php?trans_id=0000000&tok=abc123">Download Certificate</a>`
  );
  assert.equal(r.stage, "issued");
  assert.equal(r.message, "Certificate Issued.");
  assert.equal(r.downloadAvailable, true);
  assert.equal(
    r.downloadPath,
    "viewofficecopy.php?trans_id=0000000&tok=abc123"
  );
});

check("issued notSigned: no download, marker stripped from text", () => {
  const r = parsePearlEcResult(`Mesg:Certificate Issued notSigned`);
  assert.equal(r.stage, "issued-not-signed");
  assert.equal(r.message, "Certificate Issued");
  assert.equal(r.downloadAvailable, false);
});

check("in process: full stage text kept, no download", () => {
  const r = parsePearlEcResult(
    `Mesg:Application Accepted and is under Process at SRO. Please check after some time.`
  );
  assert.equal(r.stage, "in-process");
  assert.equal(
    r.message,
    "Application Accepted and is under Process at SRO. Please check after some time."
  );
  assert.equal(r.downloadAvailable, false);
});

check("submitted stage kept in full (not truncated to one word)", () => {
  const r = parsePearlEcResult(
    `Mesg:Application Submitted. Verification pending at the Sub Registrar Office.`
  );
  assert.equal(r.stage, "in-process");
  assert.ok(r.message.includes("Verification pending"));
  assert.equal(r.downloadAvailable, false);
});

check("captcha wrong detected", () => {
  const r = parsePearlEcResult(`Mesg:Invalid Captcha. Please try again.`);
  assert.equal(r.kind, "captcha-wrong");
});

check("retry-after-some-time detected (table and plain)", () => {
  assert.equal(
    parsePearlEcResult(`<table><tr><td>Retry After Some Time. . .</td></tr></table>`).kind,
    "retry"
  );
  assert.equal(parsePearlEcResult(`Retry After Some Time`).kind, "retry");
});

check("invalid / not-exists mapped", () => {
  assert.equal(parsePearlEcResult(`Mesg:Invalid Transaction ID`).kind, "invalid");
  assert.equal(
    parsePearlEcResult(`Mesg:Application Does Not Exist.`).kind,
    "not-found"
  );
});

check("entities decoded, script stripped, no garbled markup", () => {
  const r = parsePearlEcResult(
    `Mesg:<script>alert(1)</script>Certificate&nbsp;Generated &amp; ready &#8212; SRO&nbsp;Office`
  );
  assert.equal(r.message, "Certificate Generated & ready — SRO Office");
  assert.equal(r.stage, "generated");
});

check("table result: rows parsed, download element captured", () => {
  const r = parsePearlEcResult(
    `<table><tr><td>Status</td><td>Certificate Generated</td></tr>` +
      `<tr><td>Office</td><td>Dummy SRO</td></tr></table>` +
      `<button onclick="DownloadEC()">Download</button>`
  );
  assert.equal(r.stage, "generated");
  assert.deepEqual(r.rows, [
    ["Status", "Certificate Generated"],
    ["Office", "Dummy SRO"],
  ]);
  assert.equal(r.downloadAvailable, true);
});

check("table in-process: rows kept, no download", () => {
  const r = parsePearlEcResult(
    `<table><tr><td>Status</td><td>Under Process</td></tr></table>`
  );
  assert.equal(r.stage, "in-process");
  assert.equal(r.downloadAvailable, false);
});

check("foreign download URL never captured (relay stays on PEARL)", () => {
  const r = parsePearlEcResult(
    `Mesg:Application Submitted. <a href="https://example.com/evil.pdf">x</a>`
  );
  assert.equal(r.downloadPath, null);
  assert.equal(r.downloadAvailable, false);
});

check("download path builder mirrors official DownloadEC()", () => {
  assert.equal(
    ecDownloadPath("office-copy", "0000000", "tok123"),
    "viewofficecopy.php?trans_id=0000000&tok=tok123"
  );
  assert.equal(
    ecDownloadPath(null, "0000000", "tok123"),
    "viewofficecopy.php?trans_id=0000000&tok=tok123"
  );
  // Captured path keeps its shape, session tok refreshed.
  assert.equal(
    ecDownloadPath("viewofficecopy.php?trans_id=0000000&tok=old", "0000000", "new"),
    "viewofficecopy.php?trans_id=0000000&tok=new"
  );
});

check("pdf magic check", () => {
  assert.equal(isPdfBytes(new TextEncoder().encode("%PDF-1.7 dummy")), true);
  assert.equal(isPdfBytes(new TextEncoder().encode("<html>retry</html>")), false);
  assert.equal(isPdfBytes(new Uint8Array([])), false);
});

console.log(`\n${passed} EC parser checks passed`);
