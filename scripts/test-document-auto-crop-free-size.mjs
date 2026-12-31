/* Dummy tests: Document Auto Crop Free Size page.
   Run: node scripts/test-document-auto-crop-free-size.mjs */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  clampFreePageDims, clampPlacementToPage, fitPageToContent, placementBounds,
} from "../app/document-auto-crop/documentCropCore.ts";

let passed = 0;
const ok = (name, fn) => { fn(); passed++; console.log("✓", name); };

ok("clamp free page size", () => {
  assert.deepEqual(clampFreePageDims(180, 120), { w: 180, h: 120 });
  assert.deepEqual(clampFreePageDims(5, 5000), { w: 20, h: 600 });
  assert.deepEqual(clampFreePageDims(NaN, 0), { w: 210, h: 297 });
});

ok("two ID cards fit-to-content page", () => {
  const cards = [
    { x: 10, y: 10, w: 85.6, h: 54, rot: 0 },
    { x: 10, y: 68, w: 85.6, h: 54, rot: 0 },
  ];
  const fit = fitPageToContent(cards, 5);
  assert.equal(Math.round(fit.dims.w), 96); // 85.6 + 10 pad
  assert.equal(Math.round(fit.dims.h), 122); // 112 + 10
  assert.equal(fit.dx, -5); assert.equal(fit.dy, -5);
});

ok("rotated item bounds grow", () => {
  const b = placementBounds([{ x: 0, y: 0, w: 100, h: 50, rot: 90 }]);
  assert.equal(Math.round(b.maxX - b.minX), 50);
  assert.equal(Math.round(b.maxY - b.minY), 100);
});

ok("page shrink clamps item, size/rot kept", () => {
  const p = clampPlacementToPage({ x: 150, y: 250, w: 85.6, h: 54, rot: 30 }, { w: 180, h: 120 });
  assert.equal(Math.round(p.x), 94); assert.equal(p.y, 66);
  assert.equal(p.w, 85.6); assert.equal(p.rot, 30);
});

ok("empty fit is null", () => assert.equal(fitPageToContent([], 5), null));

ok("UI + output wiring present", () => {
  const src = readFileSync(new URL("../app/document-auto-crop/DocumentAutoCropTool.tsx", import.meta.url), "utf8");
  for (const needle of ["Free Size", "Fit to content", "chooseFreeSize", "fitPageToItems",
    "format: [sheets[0].dims.w, sheets[0].dims.h]", "size:${pg.dims.w}mm",
    "renderSheetCanvas(sheet.placements, sheet.dims)", "A4 Portrait", "A4 Landscape"])
    assert.ok(src.includes(needle), needle);
});

console.log(`\n${passed}/6 passed`);
