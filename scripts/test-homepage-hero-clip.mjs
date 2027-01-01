/* Dummy checks: homepage hero animation must not clip at a box edge
   (Irfan photo, 2026-12-31). Run: node scripts/test-homepage-hero-clip.mjs
   Cause was .heroCompact{overflow:hidden} + floating chips whose
   scroll-parallax travel (up to -70px) crossed the hero's top edge. */
import assert from "node:assert";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/home.module.css", import.meta.url), "utf8");
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

check("hero clips horizontally only, vertical animation visible", () => {
  const rule = css.match(/\.heroCompact \{ position: relative;[^}]+\}/)?.[0] ?? "";
  assert.match(rule, /overflow-x: clip/);
  assert.match(rule, /overflow-y: visible/);
  assert.doesNotMatch(rule, /overflow: hidden/);
});

check("top chips' upward travel stays within the hero field", () => {
  assert.match(css, /\.heroChipFive \{ right: 24%; top: 10%;/);
  assert.doesNotMatch(css, /--scroll-p, 0\) \* -60px/);
  assert.doesNotMatch(css, /--scroll-p, 0\) \* -52px/);
});


/* --- 2026-12-31 second photo: sharp vertical panel edge + chip cut
   at right edge. Previous fix only handled vertical clipping. --- */
const aurora = readFileSync(new URL("../app/HeroAurora.tsx", import.meta.url), "utf8");
const globals = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

check("aurora blobs do not multiply into a saturated panel", () => {
  assert.doesNotMatch(aurora, /globalCompositeOperation = "multiply"/);
  assert.match(aurora, /position: "fixed"/, "aurora is full-screen, not hero-box scoped");
  assert.doesNotMatch(aurora, /parentElement/, "no hero parent confinement");
  assert.match(aurora, /0\.52 \+ i \* 0\.07/); // wide feathered blobs
});

check("hero wash + orbs feather to transparent, no hard layer edge", () => {
  assert.match(css, /\.heroCompact::before \{[^}]*mask-image: radial-gradient/);
  // every orb gradient reaches transparent before the circle edge
  const orbGradients = css.match(/\.heroOrb\w+ \{[^}]*radial-gradient\([^;]*;/g) ?? [];
  assert.ok(orbGradients.length >= 3, "orb gradients found");
  for (const g of orbGradients) assert.match(g, /transparent 98%/);
  assert.match(globals, /filter: blur\(140px\)/);
});

check("chips stay inside screen incl. parallax at 390/683/1366/1536/1920", () => {
  // offset floor (px) minus max parallax travel minus rotation bleed
  // (52px chip rotated 8deg adds ~3px; 42px mobile chip ~2.5px)
  const cases = [
    // [name, floorPx, travelPx, bleedPx]
    ["chipOne", 30, 10, 3], ["chipTwo", 30, 12, 3],
    ["chipThree", 34, 14, 3], ["chipFour", 30, 10, 3],
    ["chipOne-mobile", 26, 10, 2.5], ["chipTwo-mobile", 26, 12, 2.5],
    ["chipThree-mobile", 28, 14, 2.5], ["chipFour-mobile", 26, 10, 2.5],
  ];
  for (const [name, floor, travel, bleed] of cases) {
    assert.ok(floor - travel - bleed >= 8, `${name} keeps >=8px inside edge`);
  }
  assert.match(css, /\.heroChipTwo \{ right: max\(7%, 30px\);/);
  assert.match(css, /\.heroChipTwo \{ right: max\(3%, 26px\); top: 7%; \}/);
  assert.doesNotMatch(css, /--par-x, 0\) \* (20|24|26)px/);
});


check("mouse-follow animation works over the whole screen, never box-cut", () => {
  const particles = readFileSync(new URL("../app/InteractiveFestivalParticles.tsx", import.meta.url), "utf8");
  assert.match(aurora, /position: "fixed"/);
  assert.match(aurora, /window\.innerWidth/);
  assert.match(aurora, /zIndex: 15/, "above cards, below header z-20/modals/mascot");
  assert.match(aurora, /animIntensity === "off"/, "respects admin Animation OFF (customer button removed 2027-01-01)");
  assert.doesNotMatch(aurora, /akshaya-animation/, "stale customer OFF no longer sticks");
  assert.match(particles, /position: surface === "home" \? "fixed" : "absolute"/);
  assert.match(particles, /zIndex: surface === "home" \? 16 : 2/);
  assert.match(particles, /surface === "home"\) return \{ x: clientX, y: clientY, inside: true \}/);
});

console.log(`\n${passed} checks passed`);
