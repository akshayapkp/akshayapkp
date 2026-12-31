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

console.log(`\n${passed} checks passed`);
