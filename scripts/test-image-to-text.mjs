/* Dummy tests: Image/PDF To Text layout core (no real files/OCR).
   Run: node scripts/test-image-to-text.mjs */
import assert from "node:assert/strict";
import {
  cleanSpaces, detectAlign, emptyResultError, isUsableOcr, isUsableTextLayer,
  pdfItemsToBlocks, plainTextFromPages, scoreOcrText, tesseractBlocksToLayout,
  wordsToLayoutBlocks,
} from "../app/dashboard/tools/imageToTextCore.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

/* PDF text layer: affidavit-style A4 (595x842 pt), centred heading,
   left body line, right-aligned signature line, column gap. */
const items = [
  { str: "INCOME AFFIDAVIT", transform: [1, 0, 0, 16, 220, 780], width: 155, fontName: "F1" },
  { str: "ഞാൻ,", transform: [1, 0, 0, 12, 60, 720], width: 40, fontName: "F2" },
  { str: "dummy name", transform: [1, 0, 0, 12, 110, 720], width: 70, fontName: "F2" },
  { str: "Name:", transform: [1, 0, 0, 12, 60, 680], width: 40, fontName: "F2" },
  { str: "TEST PERSON", transform: [1, 0, 0, 12, 300, 680], width: 90, fontName: "F2" },
  { str: "Signature", transform: [1, 0, 0, 12, 470, 120], width: 65, fontName: "F2" },
];
const blocks = pdfItemsToBlocks(items, 595, 842, { F1: "NotoSans-Bold", F2: "NotoSans" });

check("text layer lines grouped + ordered top-to-bottom", () => {
  assert.equal(blocks.length, 4);
  assert.equal(blocks[0].text, "INCOME AFFIDAVIT");
  assert.equal(blocks[1].text, "ഞാൻ, dummy name");
  assert.ok(blocks[0].y < blocks[1].y && blocks[1].y < blocks[3].y);
});
check("heading bold + centred, signature right, body left", () => {
  assert.equal(blocks[0].bold, true);
  assert.equal(blocks[0].align, "center");
  assert.equal(blocks[1].align, "left");
  assert.equal(blocks[3].align, "right");
});
check("wide column gap keeps visible separation", () => {
  assert.match(blocks[2].text, /Name:\s{2,}TEST PERSON/);
});
check("fontRel: heading larger than body", () => {
  assert.ok(blocks[0].fontRel > blocks[1].fontRel);
});
check("usable text layer accepted; scanned/empty rejected", () => {
  assert.equal(isUsableTextLayer(blocks), true);
  assert.equal(isUsableTextLayer([]), false);
  assert.equal(isUsableTextLayer(pdfItemsToBlocks(
    [{ str: "�".repeat(40), transform: [1, 0, 0, 12, 60, 700], width: 200 }], 595, 842)), false);
});

/* Tesseract blocks -> layout lines, junk word dropped */
const tess = [{
  paragraphs: [{ lines: [
    { text: "AKSHAYA POOKIPARAMB", confidence: 92, bbox: { x0: 500, y0: 100, x1: 1500, y1: 160 },
      words: [{ text: "AKSHAYA", confidence: 95, bbox: { x0: 500, y0: 100, x1: 950, y1: 160 } },
              { text: "POOKIPARAMB", confidence: 90, bbox: { x0: 1000, y0: 100, x1: 1500, y1: 160 } }] },
    { text: "വരുമാനം 5000", confidence: 80, bbox: { x0: 200, y0: 300, x1: 900, y1: 350 },
      words: [{ text: "വരുമാനം", confidence: 82, bbox: { x0: 200, y0: 300, x1: 600, y1: 350 } },
              { text: "|", confidence: 10, bbox: { x0: 620, y0: 300, x1: 640, y1: 350 } },
              { text: "5000", confidence: 88, bbox: { x0: 700, y0: 300, x1: 900, y1: 350 } }] },
  ] }],
}];
check("tesseract lines keep position, low-confidence junk dropped", () => {
  const out = tesseractBlocksToLayout(tess, 2000, 2800);
  assert.equal(out.length, 2);
  assert.equal(out[0].align, "center");
  assert.equal(out[1].text, "വരുമാനം 5000");
  assert.ok(Math.abs(out[1].x - 0.1) < 0.001);
});
check("words fallback clusters into lines", () => {
  const out = wordsToLayoutBlocks([
    { text: "Hello", confidence: 90, bbox: { x0: 10, y0: 10, x1: 110, y1: 40 } },
    { text: "world", confidence: 90, bbox: { x0: 130, y0: 12, x1: 230, y1: 42 } },
    { text: "Next", confidence: 90, bbox: { x0: 10, y0: 80, x1: 110, y1: 110 } },
  ], 1000, 1400);
  assert.deepEqual(out.map((b) => b.text), ["Hello world", "Next"]);
});

/* Scoring / retry gate */
check("score prefers more confident real text, penalises junk", () => {
  assert.ok(scoreOcrText("വരുമാന സർട്ടിഫിക്കറ്റ് income certificate", 90) >
            scoreOcrText("വരുമാന സർട്ടിഫിക്കറ്റ് income certificate", 40));
  assert.equal(scoreOcrText("", 90), 0);
  assert.ok(scoreOcrText("real text here ok", 80) > scoreOcrText("|||~~~^^^", 80));
});
check("usable OCR gate: empty/low-confidence triggers retry", () => {
  assert.equal(isUsableOcr("", 0), false);
  assert.equal(isUsableOcr("short", 90), false);
  assert.equal(isUsableOcr("a proper line of extracted text", 40), false);
  assert.equal(isUsableOcr("a proper line of extracted text", 80), true);
});
check("empty result error is honest, never blank", () => {
  const e = emptyResultError();
  assert.match(e.title, /No text/);
  assert.match(e.message, /handwritten/);
});

/* Cleanup + plain join */
check("cleanSpaces collapses runs and punctuation spacing", () => {
  assert.equal(cleanSpaces("  Name :   TEST   PERSON  \n\n\n\nPlace :  PKP "),
    "Name: TEST PERSON\n\nPlace: PKP");
});
check("plain join: single page bare, multi-page marked", () => {
  const page = { aspect: 0.707, source: "ocr", blocks: [
    { id: "a", text: "Line one", x: 0.1, y: 0.1, w: 0.5, h: 0.02, fontRel: 0.02, bold: false, align: "left" },
  ] };
  assert.equal(plainTextFromPages([page]), "Line one");
  assert.match(plainTextFromPages([page, page]), /--- Page 2 ---/);
});
check("detectAlign basics", () => {
  assert.equal(detectAlign(0.08, 0.8), "left");
  assert.equal(detectAlign(0.3, 0.4), "center");
  assert.equal(detectAlign(0.75, 0.17), "right");
});

console.log(`\n${passed} checks passed`);
