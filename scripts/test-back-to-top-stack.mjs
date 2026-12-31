// Back-to-top must not hide behind the floating WhatsApp button.
// Regression: both sat at bottom 96, so on scroll only a dark crescent
// of the back-to-top circle peeked out below the WhatsApp icon
// (Irfan photo 2026-12-31).
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const back = readFileSync(new URL("../app/components/BackToTop.tsx", import.meta.url), "utf8");

// Floating WhatsApp button geometry from app/page.tsx inline style.
const wa = page.match(/aria-label="WhatsApp[^"]*" style=\{\{position:"fixed",right:(\d+),bottom:(\d+),zIndex:(\d+),width:(\d+),height:(\d+)/);
assert.ok(wa, "floating WhatsApp button style not found");
const [, waRight, waBottom, , waW, waH] = wa.map(Number);

// Back-to-top geometry.
const bRight = Number(back.match(/right: (\d+),/)?.[1]);
const bBottom = Number(back.match(/bottom: "calc\((\d+)px/)?.[1]);
const bW = Number(back.match(/width: (\d+),/)?.[1]);
const bH = Number(back.match(/height: (\d+),/)?.[1]);
assert.ok([bRight, bBottom, bW, bH].every(Number.isFinite), "back-to-top geometry not found");

// No overlap: back-to-top sits fully above the WhatsApp circle.
assert.ok(
  bBottom >= waBottom + waH + 8,
  `back-to-top bottom ${bBottom} must clear WhatsApp top ${waBottom + waH} by >=8px`,
);
// Centre-aligned with the WhatsApp circle (neat stack).
assert.equal(bRight + bW / 2, waRight + waW / 2, "back-to-top must be centre-aligned with WhatsApp button");
// Still scroll-triggered and labelled.
assert.match(back, /window\.scrollY > 700/);
assert.match(back, /Back to top/);

console.log("test-back-to-top-stack: 4/4 passed");
