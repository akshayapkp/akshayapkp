/* Dummy checks for the hanging-bulb Light/Dark toggle (2026-12-30).
   Run: node scripts/test-hanging-bulb.mjs
   Guards Irfan's exact rules: small bulb, thin wire, moderate cord,
   brush = swing only, ONLY pull-down-and-release toggles (no click
   fallback), on BOTH homepage and dashboard, sun/moon buttons gone,
   dashboard toggleTheme side effects (per-login prefs) preserved. */
import assert from "node:assert";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const bulb = read("app/components/HangingBulbToggle.tsx");
const css = read("app/components/HangingBulbToggle.module.css");
const home = read("app/page.tsx");
const dash = read("app/dashboard/layout.tsx");

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

check("cord is moderate length, wire is thin", () => {
  assert.match(bulb, /BULB_CORD_LENGTH = 68/);
  assert.match(css, /\.cord \{[^}]*width: 2px/);
});

check("bulb is small, grab area larger for touch", () => {
  assert.match(css, /\.glass \{[^}]*width: 26px;[^}]*height: 28px/);
  assert.match(css, /\.bulb \{[^}]*width: 44px;[^}]*height: 52px/);
  assert.match(css, /touch-action: none/);
});

check("only pull past threshold toggles; click never toggles", () => {
  assert.match(bulb, /PULL_THRESHOLD = 30/);
  assert.match(bulb, /pulledPast[\s\S]*?toggleRef\.current\(\)/);
  assert.match(bulb, /onClick=\{\(ev\) => ev\.preventDefault\(\)\}/);
  assert.doesNotMatch(bulb, /onClick=\{[^}]*toggle/);
});

check("Enter/Space do not toggle; ArrowDown hold/release is the keyboard pull", () => {
  assert.match(bulb, /ev\.key === "Enter" \|\| ev\.key === " "/);
  assert.match(bulb, /ArrowDown/);
  assert.match(bulb, /heldMs >= 400/);
});

check("mouse brush swings without toggling", () => {
  assert.match(bulb, /pointerType !== "mouse"/);
  assert.match(bulb, /p\.velocity \+= Math\.max\(-0\.008/);
});

check("reduced motion + print hidden + pointer-events only on bulb", () => {
  assert.match(bulb, /prefers-reduced-motion/);
  assert.match(css, /@media print \{[^}]*display: none/);
  assert.match(css, /\.wrap \{[^}]*pointer-events: none/);
  assert.match(css, /\.bulb \{[^}]*pointer-events: auto/);
});

check("homepage renders bulb with shared theme key", () => {
  assert.match(home, /<HangingBulbToggle/);
  assert.match(home, /localStorage\.setItem\("theme", next \? "dark" : "light"\)/);
  assert.match(home, /classList\.toggle\("dark", next\)/);
});

check("dashboard renders bulb, sun/moon buttons removed", () => {
  assert.match(dash, /<HangingBulbToggle/);
  assert.match(dash, /onPullToggle=\{toggleTheme\}/);
  assert.doesNotMatch(dash, /<Sun |<Moon |Sun,\n|Moon,\n/);
});

check("dashboard toggleTheme side effects preserved incl. per-login prefs", () => {
  assert.match(dash, /prefs\.save\("themeMode", \{ mode: next \? "dark" : "light", animation \}\)/);
  assert.match(dash, /localStorage\.setItem\("theme", next \? "dark" : "light"\)/);
});

console.log(`\n${passed}/9 hanging-bulb checks passed`);
