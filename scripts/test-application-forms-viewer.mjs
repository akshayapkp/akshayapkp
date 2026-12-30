/* Dummy tests for Application Forms preview viewer zoom logic.
   Run: node scripts/test-application-forms-viewer.mjs — numbers only. */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  ZOOM_MAX, ZOOM_MIN, clampPage, clampZoom, fitPageScale, fitWidthScale,
  panScroll, rotatedPageSize, zoomIn, zoomOut, zoomPercent, zoomScrollAnchor,
} from "../lib/application-forms-viewer.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const near = (a, b, eps = 0.001) => assert.ok(Math.abs(a - b) < eps, `${a} !~= ${b}`);

check("zoom clamps to 25%–400% and steps by 1.25x", () => {
  assert.equal(clampZoom(0.01), ZOOM_MIN);
  assert.equal(clampZoom(99), ZOOM_MAX);
  assert.equal(clampZoom(NaN), 1);
  near(zoomIn(1), 1.25);
  near(zoomOut(1), 0.8);
  assert.equal(zoomIn(ZOOM_MAX), ZOOM_MAX);
  assert.equal(zoomOut(ZOOM_MIN), ZOOM_MIN);
  assert.equal(zoomPercent(1.256), 126);
});

check("fit width fills container minus padding (A4 in 640px panel)", () => {
  near(fitWidthScale(640, 595), (640 - 32) / 595);
  assert.equal(fitWidthScale(0, 595), 1);
  assert.equal(fitWidthScale(640, 0), 1);
  assert.equal(fitWidthScale(100000, 595), ZOOM_MAX);
});

check("fit page shows whole page (height-bound and width-bound)", () => {
  // tall container: width binds; short container: height binds
  near(fitPageScale(640, 2000, 595, 842), (640 - 32) / 595);
  near(fitPageScale(640, 500, 595, 842), (500 - 32) / 842);
  assert.equal(fitPageScale(640, 0, 595, 842), 1);
});

check("rotation swaps page size only at 90/270", () => {
  assert.deepEqual(rotatedPageSize(595, 842, 0), { width: 595, height: 842 });
  assert.deepEqual(rotatedPageSize(595, 842, 90), { width: 842, height: 595 });
  assert.deepEqual(rotatedPageSize(595, 842, 180), { width: 595, height: 842 });
  assert.deepEqual(rotatedPageSize(595, 842, -90), { width: 842, height: 595 });
});

check("page navigation clamps to real page count", () => {
  assert.equal(clampPage(0, 5), 1);
  assert.equal(clampPage(3, 5), 3);
  assert.equal(clampPage(99, 5), 5);
  assert.equal(clampPage(NaN, 5), 1);
});

check("drag pan never scrolls past edges", () => {
  assert.equal(panScroll(100, 50, 1000, 400), 150);
  assert.equal(panScroll(100, -500, 1000, 400), 0);
  assert.equal(panScroll(500, 500, 1000, 400), 600);
  assert.equal(panScroll(10, 10, 300, 400), 0); // content smaller than view
});

check("ctrl+wheel zoom anchor keeps cursor point in place", () => {
  // scroll 200, cursor 100px into view, zoom 1 -> 2: (200+100)*2-100 = 500
  assert.equal(zoomScrollAnchor(200, 100, 1, 2, 1200, 400), 500);
  // zooming out clamps at 0
  assert.equal(zoomScrollAnchor(0, 100, 2, 1, 1200, 400), 0);
});

check("viewer source: pdf.js canvas, existing print route, iframe fallback, no key", () => {
  const src = readFileSync(new URL("../app/dashboard/application-forms/FormPdfViewer.tsx", import.meta.url), "utf8");
  assert.ok(src.includes('import("pdfjs-dist")'));
  assert.ok(src.includes("formPrintUrl(file)"), "bytes via existing staff print route");
  assert.ok(src.includes("formPreviewUrl(file)"), "Drive iframe fallback kept");
  assert.ok(src.includes("requestFullscreen"));
  assert.ok(!/AIza|api[_-]?key/i.test(src), "no Drive key client-side");
  const page = readFileSync(new URL("../app/dashboard/application-forms/ApplicationFormsLibrary.tsx", import.meta.url), "utf8");
  assert.ok(page.includes("<FormPdfViewer"));
  assert.ok(!page.includes("scale-[1.3]"), "old fake CSS zoom removed");
});

console.log(`\n${passed}/8 application-forms viewer tests passed`);
