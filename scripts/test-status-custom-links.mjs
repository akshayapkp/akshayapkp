/* Dummy-data logic tests for Custom Status Links (2026-12-30).
   Run: node scripts/test-status-custom-links.mjs */
import assert from "node:assert";
import {
  MAX_STATUS_LINKS,
  SEED_STATUS_LINKS,
  isDuplicateUrl,
  linksFromPayload,
  validateStatusLinkFields,
  validateStatusLinkUrl,
  visibleStatusLinks,
} from "../lib/status-custom-links.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

check("https official link accepted", () => {
  const result = validateStatusLinkUrl("https://example.gov.in/status");
  assert.equal(result.ok, true);
});

check("http, javascript, data, empty, malformed rejected", () => {
  for (const bad of [
    "http://example.gov.in/status",
    "javascript:alert(1)",
    "data:text/html,hi",
    "vbscript:msgbox",
    "file:///etc/passwd",
    "",
    "not a link",
    "https://nodot/status",
    "https://user:pass@example.gov.in/",
  ]) {
    assert.equal(validateStatusLinkUrl(bad).ok, false, bad);
  }
});

check("field caps and allowlists enforced", () => {
  assert.equal(validateStatusLinkFields({ name: "", url: "https://example.gov.in" }).ok, false);
  assert.equal(validateStatusLinkFields({ name: "x".repeat(61), url: "https://example.gov.in" }).ok, false);
  assert.equal(validateStatusLinkFields({ name: "Ok", url: "https://example.gov.in", desc: "x".repeat(61) }).ok, false);
  assert.equal(validateStatusLinkFields({ name: "Ok", url: "https://example.gov.in", colour: "red" }).ok, false);
  assert.equal(validateStatusLinkFields({ name: "Ok", url: "https://example.gov.in", icon: "rocket" }).ok, false);
  assert.equal(validateStatusLinkFields({ name: "Ok", url: "https://example.gov.in" }).ok, true);
});

check("seeds shown only before first save", () => {
  assert.deepEqual(linksFromPayload(null).map((l) => l.id), SEED_STATUS_LINKS.map((l) => l.id));
  assert.equal(linksFromPayload({ links: [] }).length, 0);
});

check("removed seed never resurrects", () => {
  const saved = { links: [SEED_STATUS_LINKS[1]] };
  const links = linksFromPayload(saved);
  assert.deepEqual(links.map((l) => l.id), ["seed-licence-print"]);
});

check("stored payload cleaned, deduped, ordered, capped", () => {
  const many = Array.from({ length: MAX_STATUS_LINKS + 5 }, (_, i) => ({
    id: `l${i}`, name: `Link ${i}`, url: `https://example${i}.gov.in/`,
    desc: "", colour: "#2563eb", icon: "link", on: true, order: MAX_STATUS_LINKS - i,
  }));
  const links = linksFromPayload({ links: [...many, many[0], { id: "bad", name: "Bad", url: "javascript:x" }] });
  assert.equal(links.length, MAX_STATUS_LINKS);
  assert.deepEqual(links.map((l) => l.order), links.map((_, i) => i));
});

check("ON/OFF filtering", () => {
  const links = linksFromPayload({
    links: [
      { ...SEED_STATUS_LINKS[0], on: false },
      { ...SEED_STATUS_LINKS[1], on: true },
    ],
  });
  assert.deepEqual(visibleStatusLinks(links).map((l) => l.id), ["seed-licence-print"]);
});

check("duplicate URL detection with edit exception", () => {
  const links = linksFromPayload(null);
  assert.equal(isDuplicateUrl(links, SEED_STATUS_LINKS[0].url), true);
  assert.equal(isDuplicateUrl(links, SEED_STATUS_LINKS[0].url, SEED_STATUS_LINKS[0].id), false);
  assert.equal(isDuplicateUrl(links, "https://other.gov.in/"), false);
});

console.log(`\n${passed} checks passed`);
