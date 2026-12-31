/* Dummy-data tests for AKSHAYA Tab Share extension bridge.
   Run: node scripts/test-tab-share-bridge.mjs */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  TAB_SHARE_EXT_SOURCE, TAB_SHARE_FPS, TAB_SHARE_JPEG_QUALITY,
  TAB_SHARE_PAGE_SOURCE, TAB_SHARE_PROTOCOL, createTabShareRequestId,
  isValidFrameDataUrl, isValidRequestId, parseTabShareEvent,
  parseTabShareRequest, sanitizeShareableTabs,
} from "../lib/tab-share-bridge.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const reqId = createTabShareRequestId();

check("request ids are valid and unique", () => {
  assert.ok(isValidRequestId(reqId));
  assert.notEqual(reqId, createTabShareRequestId());
  assert.equal(isValidRequestId("short"), false);
  assert.equal(isValidRequestId("has space in it"), false);
  assert.equal(isValidRequestId(42), false);
});

check("page requests: only known types, start needs integer tabId", () => {
  const base = { source: TAB_SHARE_PAGE_SOURCE, protocol: TAB_SHARE_PROTOCOL, requestId: reqId };
  assert.ok(parseTabShareRequest({ ...base, type: "ping" }));
  assert.ok(parseTabShareRequest({ ...base, type: "list-tabs" }));
  assert.ok(parseTabShareRequest({ ...base, type: "start-capture", tabId: 7 }));
  assert.equal(parseTabShareRequest({ ...base, type: "start-capture" }), null);
  assert.equal(parseTabShareRequest({ ...base, type: "start-capture", tabId: -1 }), null);
  assert.equal(parseTabShareRequest({ ...base, type: "start-capture", tabId: 1.5 }), null);
  assert.equal(parseTabShareRequest({ ...base, type: "eval" }), null);
  // Wrong source (e.g. customer page spoofing) is rejected.
  assert.equal(parseTabShareRequest({ ...base, source: TAB_SHARE_EXT_SOURCE, type: "ping" }), null);
  assert.equal(parseTabShareRequest({ ...base, protocol: 99, type: "ping" }), null);
  assert.equal(parseTabShareRequest(null), null);
  assert.equal(parseTabShareRequest("ping"), null);
});

check("extension events: source/type/frame validation", () => {
  const base = { source: TAB_SHARE_EXT_SOURCE, protocol: TAB_SHARE_PROTOCOL, requestId: reqId };
  assert.ok(parseTabShareEvent({ ...base, type: "pong" }));
  assert.ok(parseTabShareEvent({ ...base, type: "tabs", tabs: [] }));
  assert.equal(parseTabShareEvent({ ...base, type: "tabs", tabs: "x" }), null);
  const frame = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
  assert.ok(parseTabShareEvent({ ...base, type: "frame", dataUrl: frame }));
  assert.equal(parseTabShareEvent({ ...base, type: "frame", dataUrl: "data:text/html;base64,PHNjcmlwdD4=" }), null);
  assert.equal(parseTabShareEvent({ ...base, type: "frame", dataUrl: "https://evil.test/x.jpg" }), null);
  assert.equal(parseTabShareEvent({ ...base, source: TAB_SHARE_PAGE_SOURCE, type: "pong" }), null);
  assert.equal(isValidFrameDataUrl("data:image/jpeg;base64," + "A".repeat(4_000_001)), false);
});

check("tab list sanitising: domain only, dedupe, junk dropped", () => {
  const tabs = sanitizeShareableTabs([
    { id: 3, title: "K-SMART", domain: "ksmart.lsgkerala.gov.in", favIconUrl: "https://ksmart.lsgkerala.gov.in/f.ico", active: false },
    { id: 3, title: "dupe", domain: "x.test" },
    { id: -1, title: "bad" },
    { id: 4, title: "", domain: "not a domain!", favIconUrl: "javascript:alert(1)" },
    "junk",
    null,
  ]);
  assert.equal(tabs.length, 2);
  assert.equal(tabs[0].title, "K-SMART");
  assert.equal(tabs[0].domain, "ksmart.lsgkerala.gov.in");
  assert.equal(tabs[1].domain, "");
  assert.equal(tabs[1].favIconUrl, null);
  assert.deepEqual(sanitizeShareableTabs("nope"), []);
});

check("frame pacing sane for centre computers", () => {
  assert.ok(TAB_SHARE_FPS >= 5 && TAB_SHARE_FPS <= 12);
  assert.ok(TAB_SHARE_JPEG_QUALITY >= 50 && TAB_SHARE_JPEG_QUALITY <= 85);
});

check("extension manifest: narrow bridge, justified permissions", () => {
  const manifest = JSON.parse(
    readFileSync(new URL("../extensions/akshaya-tab-share/manifest.json", import.meta.url), "utf8")
  );
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.browser_specific_settings.gecko.id.includes("@"));
  assert.deepEqual(manifest.permissions, ["tabs"]);
  // captureTab requires <all_urls> in Firefox — documented in README.
  assert.deepEqual(manifest.host_permissions, ["<all_urls>"]);
  const matches = manifest.content_scripts[0].matches;
  assert.ok(matches.length >= 4);
  for (const pattern of matches) {
    assert.ok(pattern.includes("/customer-screen-share"), pattern);
    assert.ok(!pattern.includes("share-view"), pattern);
  }
  const declared =
    manifest.browser_specific_settings.gecko.data_collection_permissions.required;
  assert.ok(declared.includes("websiteContent"));
});

check("extension background: sender validation + captureTab only", () => {
  const bg = readFileSync(
    new URL("../extensions/akshaya-tab-share/background.js", import.meta.url), "utf8"
  );
  assert.ok(bg.includes("tabs.captureTab"));
  assert.ok(bg.includes("isAllowedToolUrl"));
  assert.ok(bg.includes("/customer-screen-share"));
  assert.ok(bg.includes("/share-view")); // excluded from shareable tabs
  assert.ok(!bg.includes("captureVisibleTab")); // chosen tab, not active tab
  assert.ok(!bg.includes("eval("));
  const content = readFileSync(
    new URL("../extensions/akshaya-tab-share/content.js", import.meta.url), "utf8"
  );
  assert.ok(content.includes("event.origin !== window.location.origin"));
  assert.ok(content.includes("event.source !== window"));
});

console.log(`\n${passed} checks passed`);
