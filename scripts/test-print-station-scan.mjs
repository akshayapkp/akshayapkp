/* Pure-logic tests for the Print Station scanner core + scanned-PDF
   shape. Run: node scripts/test-print-station-scan.mjs
   Dummy data only; writes the sample scanned PDF to the path in
   SCAN_SAMPLE_PDF when set (demo evidence), otherwise a temp file. */
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import {
  A4_PAGE_PT,
  StabilityTracker,
  a4PageForImage,
  aspectCheck,
  coverTransform,
  fitImageOnPage,
  guideRect,
  mapBoxPointToVideo,
  mapVideoPointToBox,
  quadMovement,
  scanFileName,
  smoothQuad,
} from "../lib/print-station-scan-core.ts";

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log("ok -", name);
};
const near = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;

/* ---- object-cover overlay mapping ---- */
check("cover: portrait video in taller phone box crops left/right", () => {
  // 720x1280 video into 390x700 box: scale by height, width overflows.
  const t = coverTransform(720, 1280, 390, 700);
  assert.ok(near(t.scale, 700 / 1280));
  assert.ok(t.offsetX < 0 && near(t.offsetY, 0));
  // Video centre lands on box centre.
  const c = mapVideoPointToBox({ x: 360, y: 640 }, 720, 1280, 390, 700);
  assert.ok(near(c.x, 195) && near(c.y, 350));
  // A document corner at video (100,200) maps inside the box, and the
  // inverse mapping round-trips exactly.
  const p = mapVideoPointToBox({ x: 100, y: 200 }, 720, 1280, 390, 700);
  const back = mapBoxPointToVideo(p, 720, 1280, 390, 700);
  assert.ok(near(back.x, 100) && near(back.y, 200));
});

check("cover: landscape video in portrait box crops heavily, still exact", () => {
  const t = coverTransform(1920, 1080, 390, 700);
  assert.ok(near(t.scale, 700 / 1080));
  assert.ok(t.offsetX < -300);
  const p = mapVideoPointToBox({ x: 960, y: 540 }, 1920, 1080, 390, 700);
  assert.ok(near(p.x, 195) && near(p.y, 350));
  const corner = mapVideoPointToBox({ x: 700, y: 100 }, 1920, 1080, 390, 700);
  const back = mapBoxPointToVideo(corner, 1920, 1080, 390, 700);
  assert.ok(near(back.x, 700) && near(back.y, 100));
});

check("cover: exact-fit box is identity", () => {
  const p = mapVideoPointToBox({ x: 50, y: 80 }, 400, 800, 400, 800);
  assert.ok(near(p.x, 50) && near(p.y, 80));
});

/* ---- smoothing + movement ---- */
const quad = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.9, y: 0.9 },
  { x: 0.1, y: 0.9 },
];
check("smoothQuad moves part-way, first quad passes through", () => {
  assert.deepEqual(smoothQuad(null, quad), quad);
  const moved = quad.map((p) => ({ x: p.x + 0.1, y: p.y }));
  const s = smoothQuad(quad, moved, 0.5);
  assert.ok(near(s[0].x, 0.15));
  assert.ok(quadMovement(quad, quad) === 0);
  assert.ok(quadMovement(quad, moved) > 0.05);
});

/* ---- stability / auto-capture decision ---- */
check("stability: still confident quad captures after hold time", () => {
  const tr = new StabilityTracker(900, 0.012, 0.6);
  assert.equal(tr.update(quad, 0.9, 0).shouldCapture, false);
  assert.equal(tr.update(quad, 0.9, 300).progress > 0, true);
  assert.equal(tr.update(quad, 0.9, 600).shouldCapture, false);
  const done = tr.update(quad, 0.9, 950);
  assert.equal(done.shouldCapture, true);
  assert.equal(done.progress, 1);
});

check("stability: movement restarts the clock", () => {
  const tr = new StabilityTracker(900, 0.012, 0.6);
  tr.update(quad, 0.9, 0);
  tr.update(quad, 0.9, 800);
  const moved = quad.map((p) => ({ x: p.x + 0.05, y: p.y }));
  assert.equal(tr.update(moved, 0.9, 900).progress, 0);
  assert.equal(tr.update(moved, 0.9, 1500).shouldCapture, false);
  assert.equal(tr.update(moved, 0.9, 1850).shouldCapture, true);
});

check("stability: tiny jitter does not restart", () => {
  const tr = new StabilityTracker(900, 0.012, 0.6);
  tr.update(quad, 0.9, 0);
  const jitter = quad.map((p, i) => ({
    x: p.x + (i % 2 ? 0.004 : -0.004),
    y: p.y + 0.003,
  }));
  tr.update(jitter, 0.9, 450);
  assert.equal(tr.update(jitter, 0.9, 920).shouldCapture, true);
});

check("stability: lost quad or low confidence never captures", () => {
  const tr = new StabilityTracker(900, 0.012, 0.6);
  tr.update(quad, 0.9, 0);
  assert.equal(tr.update(null, 0, 500).tracking, false);
  assert.equal(tr.update(quad, 0.9, 1400).shouldCapture, false);
  const tr2 = new StabilityTracker(900, 0.012, 0.6);
  tr2.update(quad, 0.5, 0);
  assert.equal(tr2.update(quad, 0.5, 2000).shouldCapture, false);
});

/* ---- aspect checks ---- */
check("aspect: A4 portrait and landscape both ok, square is not", () => {
  assert.equal(aspectCheck("a4", 210 / 297).ok, true);
  assert.equal(aspectCheck("a4", 297 / 210).ok, true);
  assert.equal(aspectCheck("a4", 297 / 210).orientation, "landscape");
  // Perspective-shortened A4 still passes.
  assert.equal(aspectCheck("a4", 0.85).ok, true);
  assert.equal(aspectCheck("a4", 1.0).ok, false);
  assert.ok(aspectCheck("a4", 297 / 210).score > 0.99);
});

check("aspect: ID card landscape and upright both ok", () => {
  assert.equal(aspectCheck("id", 85.6 / 54).ok, true);
  assert.equal(aspectCheck("id", 54 / 85.6).ok, true);
  assert.equal(aspectCheck("id", 54 / 85.6).orientation, "portrait");
  assert.equal(aspectCheck("id", 1.0).ok, false);
});

check("guideRect: centred, inside box, right shape", () => {
  const a4 = guideRect("a4", 390, 700);
  assert.ok(a4.x > 0 && a4.y > 0 && a4.x + a4.width < 1 && a4.y + a4.height < 1);
  assert.ok(near(a4.x, 1 - a4.x - a4.width, 0.001));
  const drawnAspect = (a4.width * 390) / (a4.height * 700);
  assert.ok(near(drawnAspect, 210 / 297, 0.01));
  const id = guideRect("id", 390, 700);
  const idAspect = (id.width * 390) / (id.height * 700);
  assert.ok(near(idAspect, 85.6 / 54, 0.01));
});

/* ---- PDF layout ---- */
check("a4PageForImage orients the sheet, stays true A4", () => {
  assert.deepEqual(a4PageForImage(1240, 1754), {
    width: A4_PAGE_PT.width,
    height: A4_PAGE_PT.height,
  });
  assert.deepEqual(a4PageForImage(1754, 1240), {
    width: A4_PAGE_PT.height,
    height: A4_PAGE_PT.width,
  });
});

check("fitImageOnPage preserves aspect and centres", () => {
  const fit = fitImageOnPage(1240, 1754, A4_PAGE_PT.width, A4_PAGE_PT.height);
  assert.ok(near(fit.width / fit.height, 1240 / 1754, 0.001));
  assert.ok(fit.x >= 18 - 0.01 && fit.y >= 18 - 0.01);
  assert.ok(near(fit.x, (A4_PAGE_PT.width - fit.width) / 2));
  // A wide image on a portrait page is width-bound, never squashed.
  const wide = fitImageOnPage(2000, 1000, A4_PAGE_PT.width, A4_PAGE_PT.height);
  assert.ok(near(wide.width / wide.height, 2, 0.001));
  assert.ok(near(wide.width, A4_PAGE_PT.width - 36));
});

check("scanFileName format", () => {
  assert.equal(
    scanFileName(new Date(2026, 11, 29, 18, 55)),
    "Scan_20261229_1855.pdf",
  );
});

/* ---- scanned PDF: page count + true A4 sizes from dummy pages ---- */
// 1x1 PNG, stretched by pdf-lib to the dummy page pixel sizes via the
// same fit maths the scanner uses (layout only — content is dummy).
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  "base64",
);

const dummyPages = [
  { width: 1240, height: 1754 }, // portrait A4 scan
  { width: 1754, height: 1240 }, // landscape A4 scan
  { width: 1100, height: 1500 }, // slightly off-ratio scan
];
const pdf = await PDFDocument.create();
for (const img of dummyPages) {
  const embedded = await pdf.embedPng(TINY_PNG);
  const pageSize = a4PageForImage(img.width, img.height);
  const page = pdf.addPage([pageSize.width, pageSize.height]);
  const fit = fitImageOnPage(img.width, img.height, pageSize.width, pageSize.height);
  page.drawImage(embedded, fit);
}
const bytes = await pdf.save();
const reopened = await PDFDocument.load(bytes);
assert.equal(reopened.getPageCount(), 3);
const sizes = reopened.getPages().map((p) => p.getSize());
assert.ok(near(sizes[0].width, A4_PAGE_PT.width, 0.1));
assert.ok(near(sizes[0].height, A4_PAGE_PT.height, 0.1));
assert.ok(near(sizes[1].width, A4_PAGE_PT.height, 0.1));
assert.ok(near(sizes[1].height, A4_PAGE_PT.width, 0.1));
passed++;
console.log("ok - scanned PDF has 3 pages at true A4 sizes");

const outPath =
  process.env.SCAN_SAMPLE_PDF || join(tmpdir(), "print-station-scan-sample.pdf");
writeFileSync(outPath, bytes);
console.log(`sample PDF written: ${outPath} (${bytes.length} bytes)`);
console.log(`\n${passed} checks passed`);
