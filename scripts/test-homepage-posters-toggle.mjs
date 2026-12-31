/* Dummy checks for the homepage posters hide setting (Irfan,
   2026-12-31). Run: node scripts/test-homepage-posters-toggle.mjs
   The setting lives in the existing central homepage-settings JSON
   payload (admin PUT /api/homepage-settings, public GET), default
   shown. OFF removes the whole poster section from the DOM (no
   placeholder), so sections below move up with no blank gap. */
import assert from "node:assert";
import { readFileSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname;
const home = readFileSync(root + "app/page.tsx", "utf8");
const settings = readFileSync(root + "app/dashboard/settings/page.tsx", "utf8");

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

check("homepage default = posters shown; only explicit false hides", () => {
  assert.match(home, /showPosters: true,/);
  assert.match(home, /showPosters: savedSettings\.showPosters !== false,/);
});

check("poster section is conditionally rendered, removed whole when OFF", () => {
  const start = home.indexOf("{homepageSettings.showPosters && (");
  const section = home.indexOf('data-testid="homepage-posters-section"');
  const notices = home.indexOf("<HomeNotices />");
  assert.ok(start > -1 && section > start && notices > section);
  // The conditional closes right after the section, before HomeNotices:
  // nothing (no spacer/min-height wrapper) is left in its place.
  const between = home.slice(home.indexOf("</section>", section), notices);
  assert.match(between, /^\s*<\/section>\s*\)\}\s*$/);
});

check("auto-advance pauses while posters are hidden", () => {
  assert.match(home, /if \(!homepageSettings\.showPosters \|\| featuredPaused/);
});

check("admin toggle in Customer Homepage + Posters tabs, default ON", () => {
  assert.match(settings, /showPosters: true,/);
  assert.match(settings, /showPosters: saved\.showPosters !== false,/);
  const toggles = settings.match(/data-testid="homepage-posters-toggle"/g) ?? [];
  assert.equal(toggles.length, 2);
  assert.match(settings, /checked=\{settings\.showPosters\}/);
});

check("setting persists in the existing central payload, no migration", () => {
  // saveSettings PUTs the whole settings object (showPosters included)
  // to the existing admin-only homepage-settings route.
  assert.match(settings, /body: JSON\.stringify\(\{ homepageSettings: next \}\)/);
});

console.log(`\n${passed} checks passed`);
