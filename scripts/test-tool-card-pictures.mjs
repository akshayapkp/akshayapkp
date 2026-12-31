/* Dummy-data tests for Tools-page card pictures (2026-12-31).
   Run: node scripts/test-tool-card-pictures.mjs
   Every registered tool must have a picture in the central mapping,
   every mapped file must exist in public/ and stay web-light, and
   the reference-tools pictures must stay ready for that round. */
import assert from "node:assert";
import { existsSync, statSync } from "node:fs";
import { TOOL_CARD_PICTURES, toolPictureFor } from "../lib/tool-card-pictures.ts";
import { toolFeatures } from "../lib/site-features.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

check("every registered Tools-page tool has a card picture", () => {
  const missing = toolFeatures()
    .map((item) => item.tool.url)
    .filter((url) => !toolPictureFor(url));
  assert.deepEqual(missing, []);
});

check("reference-tools pictures are ready ahead of registration", () => {
  for (const url of ["/pdf-tools", "/jpg-tool", "/psc-photo", "/couple-photo", "/name-slip", "/break"]) {
    assert.ok(toolPictureFor(url), `${url} picture mapped`);
  }
});

check("every mapped picture file exists and is under 80 KB", () => {
  for (const [url, src] of Object.entries(TOOL_CARD_PICTURES)) {
    const file = new URL(`../public${src}`, import.meta.url);
    assert.ok(existsSync(file), `${url} -> ${src} exists`);
    assert.ok(statSync(file).size < 80 * 1024, `${src} under 80 KB`);
  }
});

check("unknown / external links fall back to no picture", () => {
  assert.equal(toolPictureFor("https://example.com"), undefined);
  assert.equal(toolPictureFor(""), undefined);
});

console.log(`\n${passed} checks passed`);
