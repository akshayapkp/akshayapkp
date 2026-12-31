/* Dummy-data tests for Document Auto Crop sheet operations.
   Run: node scripts/test-document-auto-crop-sheets.mjs */
import assert from "node:assert";
import {
  copyPlacementToSheet, deleteSheet, movePlacementToSheet,
  normalizeSheets, resizeFromCorner,
} from "../app/document-auto-crop/sheetOps.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const P = (docId, sheet, x, y, w, h, rot = 0) => ({ docId, sheet, x, y, w, h, rot });
const PORTRAIT = { w: 210, h: 297 };
const LANDSCAPE = { w: 297, h: 210 };

check("resize SE corner grows, NW anchor stays", () => {
  const r = resizeFromCorner(P("a", 0, 10, 10, 100, 50), "se", 20, 10, false);
  assert.deepEqual([r.x, r.y, r.w, r.h], [10, 10, 120, 60]);
});

check("resize NW corner shrinks, SE anchor stays", () => {
  const r = resizeFromCorner(P("a", 0, 10, 10, 100, 50), "nw", 20, 10, false);
  assert.deepEqual([r.x, r.y, r.w, r.h], [30, 20, 80, 40]);
  assert.equal(r.x + r.w, 110);
  assert.equal(r.y + r.h, 60);
});

check("resize NE and SW corners anchor opposite corner", () => {
  const ne = resizeFromCorner(P("a", 0, 10, 10, 100, 50), "ne", 20, -10, false);
  assert.deepEqual([ne.x, ne.y, ne.w, ne.h], [10, 0, 120, 60]);
  const sw = resizeFromCorner(P("a", 0, 10, 10, 100, 50), "sw", -20, 10, false);
  assert.deepEqual([sw.x, sw.y, sw.w, sw.h], [-10, 10, 120, 60]);
});

check("Shift keep-shape preserves aspect from any corner", () => {
  const r = resizeFromCorner(P("a", 0, 10, 10, 100, 50), "nw", -20, 999, true);
  assert.equal(r.w / r.h, 2);
  assert.equal(r.x + r.w, 110);
  assert.equal(r.y + r.h, 60);
});

check("resize never below minimum size", () => {
  const r = resizeFromCorner(P("a", 0, 10, 10, 100, 50), "se", -500, -500, false);
  assert.deepEqual([r.w, r.h], [10, 10]);
});

check("delete one of 2 sheets leaves other intact, indices shift", () => {
  const list = [P("p1", 0, 5, 5, 200, 283), P("p2", 1, 7, 7, 200, 283)];
  const r = deleteSheet(list, ["portrait", "landscape"], 0);
  assert.deepEqual(r.removedDocIds, ["p1"]);
  assert.equal(r.placements.length, 1);
  assert.equal(r.placements[0].docId, "p2");
  assert.equal(r.placements[0].sheet, 0);
  assert.deepEqual(r.orientations, ["landscape"]);
  // original untouched (undo snapshot safety)
  assert.equal(list.length, 2);
});

check("delete sheet with several images removes only those", () => {
  const list = [P("a", 0, 0, 0, 50, 30), P("b", 0, 60, 0, 50, 30), P("c", 1, 0, 0, 80, 80)];
  const r = deleteSheet(list, ["portrait", "portrait"], 0);
  assert.deepEqual(r.removedDocIds.sort(), ["a", "b"]);
  assert.deepEqual(r.placements.map((f) => f.docId), ["c"]);
});

check("move image Sheet 1 -> Sheet 2 keeps size/rotation, clamps inside", () => {
  const list = [P("p1", 0, 5, 5, 200, 283, 90), P("p2", 1, 7, 7, 100, 140)];
  const moved = movePlacementToSheet(list, "p1", 1, LANDSCAPE);
  const p1 = moved.find((f) => f.docId === "p1");
  assert.equal(p1.sheet, 1);
  assert.equal(p1.rot, 90);
  // Rotated 90°, footprint is 283 wide x 200 tall: fits landscape
  // exactly, so size is kept and the rotated box sits inside.
  assert.deepEqual([p1.w, p1.h], [200, 283]);
  const boxX = p1.x + (p1.w - p1.h) / 2;
  const boxY = p1.y + (p1.h - p1.w) / 2;
  assert.ok(boxX >= -0.01 && boxY >= -0.01);
  assert.ok(boxX + p1.h <= 297.01 && boxY + p1.w <= 210.01);
  // other placement untouched
  assert.deepEqual(moved.find((f) => f.docId === "p2"), list[1]);
});

check("move that fits keeps exact size", () => {
  const list = [P("a", 0, 10, 10, 100, 140), P("b", 1, 0, 0, 50, 50)];
  const moved = movePlacementToSheet(list, "a", 1, PORTRAIT);
  const a = moved.find((f) => f.docId === "a");
  assert.deepEqual([a.sheet, a.w, a.h], [1, 100, 140]);
});

check("move oversize image scales to fit, aspect kept", () => {
  const list = [P("a", 0, 5, 5, 200, 283), P("b", 1, 0, 0, 50, 50)];
  const a = movePlacementToSheet(list, "a", 1, LANDSCAPE).find((f) => f.docId === "a");
  assert.ok(a.h <= 210.01 && a.w <= 297.01);
  assert.ok(Math.abs(a.w / a.h - 200 / 283) < 0.001);
  assert.ok(a.x >= 0 && a.y >= 0);
});

check("copy to other sheet adds new doc, original stays", () => {
  const list = [P("a", 0, 10, 10, 100, 140), P("b", 1, 0, 0, 50, 50)];
  const copied = copyPlacementToSheet(list, "a", "a-copy", 1, PORTRAIT);
  assert.equal(copied.length, 3);
  assert.equal(copied.find((f) => f.docId === "a").sheet, 0);
  assert.equal(copied.find((f) => f.docId === "a-copy").sheet, 1);
});

check("normalize compacts empty sheet, orientations follow", () => {
  const list = [P("a", 1, 0, 0, 50, 50), P("b", 2, 0, 0, 50, 50)];
  const r = normalizeSheets(list, ["portrait", "landscape", "portrait"]);
  assert.deepEqual(r.placements.map((f) => f.sheet), [0, 1]);
  assert.deepEqual(r.orientations, ["landscape", "portrait"]);
});

{
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../app/document-auto-crop/DocumentAutoCropTool.tsx", import.meta.url), "utf8");
  assert.ok(src.includes("grid shrink-0 grid-cols-2"), "slot grid must not flex-1 stretch");
  assert.ok(src.includes("h-[190px]"), "slot boxes fixed 190px tall");
  assert.ok(src.includes('aspectRatio: "210 / 297"'), "empty A4 preview is a balanced sheet");
  assert.ok(src.includes("Move to Sheet") && src.includes("Delete Sheet"), "move/delete sheet UI present");
  assert.ok(src.includes('aria-label={`Resize from ${c} corner`}'), "4 corner resize handles present");
  passed++;
  console.log("ok - start-state fit + move/delete/corner UI present in source");
}

console.log(`\n${passed} checks passed`);
