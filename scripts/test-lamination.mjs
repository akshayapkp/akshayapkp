/* Dummy-data tests for Lamination & PVC core.
   Run: node scripts/test-lamination.mjs */
import assert from "node:assert";
import {
  CARD_PRESETS, cardBoxes, clampOffsetMm, clampRect, cutMarkSegments,
  detectCardType, emptySeparatePair, extractRects, fileNameStem,
  foldLines, isPdfPasswordError, layoutSheets, matchCustomPreset,
  miscSideHeightMm, openWithPasswordFlow, parseCustomPresets,
  presetById, pvcDrawRect, removeCustomPreset, removeSeparateSide,
  separateLayoutPreset, separatePairStatus, serializeCustomPresets,
  setSeparateSide, sideFileKind, sizeLabel, snapOffsetMm,
  trimToContent, upsertCustomPreset,
} from "../app/lamination/laminationCore.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const acheck = async (name, fn) => { await fn(); passed++; console.log("ok -", name); };

/* ---- detection ---- */
check("detects eAadhaar from UIDAI text", () => {
  const r = detectCardType({ text: "Unique Identification Authority of India Aadhaar", fileName: "x.pdf", pageCount: 1 });
  assert.equal(r.type, "aadhaar"); assert.equal(r.confidence, "high");
});
check("detects voter from Election Commission text", () => {
  assert.equal(detectCardType({ text: "Election Commission of India Elector EPIC", fileName: "x.pdf" }).type, "voter");
});
check("detects DL / RC / MEDiSEP / UHID / Kathir", () => {
  assert.equal(detectCardType({ text: "Driving Licence Sarathi" }).type, "dl");
  assert.equal(detectCardType({ text: "Certificate of Registration Vehicle Class Chassis" }).type, "rc");
  assert.equal(detectCardType({ text: "MEDiSEP card" }).type, "medisep");
  assert.equal(detectCardType({ text: "UHID health id" }).type, "uhid");
  assert.equal(detectCardType({ text: "Kathir card" }).type, "kathir");
});
check("filename hints work when no text layer", () => {
  assert.equal(detectCardType({ text: "", fileName: "my-voter-id.pdf" }).type, "voter");
  assert.equal(detectCardType({ text: "", fileName: "medisep-card.pdf" }).type, "medisep");
});
check("unknown falls back to Misc low confidence", () => {
  const r = detectCardType({ text: "hello world", fileName: "scan001.pdf", pageCount: 2 });
  assert.equal(r.type, "misc"); assert.equal(r.confidence, "low");
});
check("weak single-A4 hint alone does not force Aadhaar", () => {
  const r = detectCardType({ text: "", fileName: "scan.pdf", pageCount: 1, pageAspect: 0.707 });
  assert.equal(r.type, "misc");
});

/* ---- sizes ---- */
check("preset sizes match reference measurements", () => {
  const by = Object.fromEntries(CARD_PRESETS.map((p) => [p.id, p]));
  assert.deepEqual([by.dl.sideWmm, by.dl.sideHmm], [90, 57.1]);
  assert.deepEqual([by.rc.sideWmm, by.rc.sideHmm], [90, 55.9]);
  assert.deepEqual([by.medisep.sideWmm, by.medisep.sideHmm], [90, 56.5]);
  assert.deepEqual([by.kathir.sideWmm, by.kathir.sideHmm], [90, 55]);
  assert.deepEqual([by.aadhaar.sideWmm * 2, by.aadhaar.sideHmm], [180, 56.3]);
  assert.equal(by.misc.sideHmm, null);
});
check("misc height rule: keep <=57, stretch/shrink to 60 above", () => {
  assert.equal(miscSideHeightMm(90 / 50), 50);
  assert.equal(miscSideHeightMm(90 / 57), 57);
  assert.equal(miscSideHeightMm(90 / 58.5), 60);
  assert.equal(miscSideHeightMm(90 / 70), 60);
});
check("size label uses correct cm (not mm-as-cm bug)", () => {
  assert.equal(sizeLabel(90, 56.47), "9.0 cm × 5.65 cm");
});

/* ---- layout geometry ---- */
const card = (id, type, extra = {}) => ({
  id, preset: presetById(type), frontAspect: 1.6, hasBack: true,
  orientation: "horizontal", ...extra,
});
check("DL strip: front+back side by side, 180mm wide, centred", () => {
  const { placements, sheetCount } = layoutSheets([card("a", "dl")]);
  assert.equal(sheetCount, 1);
  assert.equal(placements.length, 2);
  assert.deepEqual([placements[0].xMm, placements[0].yMm, placements[0].wMm, placements[0].hMm], [15, 10, 90, 57.1]);
  assert.equal(placements[1].xMm, 105);
  assert.equal(placements[1].xMm + placements[1].wMm, 195);
});
check("eAadhaar single strip 180x56.3 at 10mm top", () => {
  const { placements } = layoutSheets([card("a", "aadhaar", { hasBack: false })]);
  assert.equal(placements.length, 1);
  assert.deepEqual([placements[0].side, placements[0].xMm, placements[0].yMm, placements[0].wMm, placements[0].hMm],
    ["strip", 15, 10, 180, 56.3]);
});
check("strips paginate instead of hard-stopping (6 DL = 2 sheets)", () => {
  const cards = Array.from({ length: 6 }, (_, i) => card(`c${i}`, "dl"));
  const { placements, sheetCount } = layoutSheets(cards);
  assert.equal(sheetCount, 2);
  assert.ok(placements.every((p) => p.yMm + p.hMm <= 297 - 8 + 0.001));
  assert.equal(placements.filter((p) => p.sheet === 0).length, 8); // 4 rows sheet 1
});
check("UHID grid: 10 per sheet 2x5, 11th on sheet 2", () => {
  const cards = Array.from({ length: 11 }, (_, i) =>
    card(`u${i}`, "uhid", { hasBack: false }));
  const { placements, sheetCount } = layoutSheets(cards);
  assert.equal(sheetCount, 2);
  assert.equal(placements.filter((p) => p.sheet === 0).length, 10);
  assert.deepEqual([placements[1].xMm, placements[2].yMm], [105, 10 + 54.4]);
});
check("misc vertical rotates halves toward each other", () => {
  const { placements } = layoutSheets([card("m", "misc", { orientation: "vertical" })]);
  assert.deepEqual(placements.map((p) => p.rotateDeg), [-90, 90]);
  assert.equal(placements[0].hMm, 90);
});
check("front-only card places one side centred", () => {
  const { placements } = layoutSheets([card("a", "rc", { hasBack: false })]);
  assert.equal(placements.length, 1);
  assert.equal(placements[0].xMm, 60);
});

/* ---- crop helpers ---- */
check("clampRect keeps rect inside page", () => {
  assert.deepEqual(clampRect({ x: 0.9, y: -1, w: 0.5, h: 2 }), { x: 0.5, y: 0, w: 0.5, h: 1 });
});
check("extract regions: aadhaar bottom strip, voter halves", () => {
  const a = extractRects(presetById("aadhaar"));
  assert.ok(a.front.y > 0.6 && a.back === null);
  const v = extractRects(presetById("voter"));
  assert.ok(v.front.x < 0.5 && v.back.x >= 0.5);
});
check("trimToContent finds card edges, blank stays region", () => {
  const w = 100, h = 100;
  const rgba = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 20; y < 60; y++) for (let x = 10; x < 90; x++) {
    const i = (y * w + x) * 4; rgba[i] = 30; rgba[i + 1] = 60; rgba[i + 2] = 140;
  }
  const r = trimToContent(rgba, w, h);
  assert.ok(Math.abs(r.x - 0.1) < 0.02 && Math.abs(r.y - 0.2) < 0.02);
  assert.ok(Math.abs(r.w - 0.8) < 0.03 && Math.abs(r.h - 0.4) < 0.03);
  const blank = trimToContent(new Uint8ClampedArray(w * h * 4).fill(255), w, h,
    { x: 0.1, y: 0.1, w: 0.5, h: 0.5 });
  assert.deepEqual(blank, { x: 0.1, y: 0.1, w: 0.5, h: 0.5 });
});

/* ---- PVC ---- */
check("PVC stretch fills 1016x638, fit centres keeping shape", () => {
  assert.deepEqual(pvcDrawRect(800, 800, "stretch"), { dx: 0, dy: 0, dw: 1016, dh: 638 });
  const fit = pvcDrawRect(800, 800, "fit");
  assert.deepEqual(fit, { dx: 189, dy: 0, dw: 638, dh: 638 });
});

/* ---- custom presets ---- */
const preset = {
  id: "p1", name: "Aadhaar", keywords: ["uidai", "unique identification"],
  baseType: "aadhaar", frontCrop: { x: 0.07, y: 0.72, w: 0.86, h: 0.2 },
  backCrop: null, border: true, orientation: "horizontal", createdAt: 1,
};
check("preset save/parse round-trip, junk rejected", () => {
  const list = parseCustomPresets(serializeCustomPresets([preset]));
  assert.equal(list.length, 1); assert.equal(list[0].name, "Aadhaar");
  assert.deepEqual(parseCustomPresets("not json"), []);
  assert.deepEqual(parseCustomPresets(JSON.stringify([{ id: 1 }])), []);
  assert.deepEqual(parseCustomPresets(null), []);
});
check("preset auto-matches by keyword/name, longest wins", () => {
  const other = { ...preset, id: "p2", name: "Card", keywords: ["card"] };
  const hit = matchCustomPreset(
    { text: "Unique Identification Authority card", fileName: "x.pdf" }, [other, preset]);
  assert.equal(hit.id, "p1");
  assert.equal(matchCustomPreset({ text: "nothing", fileName: "y.pdf" }, [preset]), null);
});
check("upsert replaces same id, remove deletes", () => {
  let list = upsertCustomPreset([], preset);
  list = upsertCustomPreset(list, { ...preset, name: "Aadhaar New" });
  assert.equal(list.length, 1); assert.equal(list[0].name, "Aadhaar New");
  assert.deepEqual(removeCustomPreset(list, "p1"), []);
});

/* ---- password flow ---- */
const pwError = () => Object.assign(new Error("No password given"), { name: "PasswordException", code: 1 });
check("fileNameStem strips extension", () => {
  assert.equal(fileNameStem("IRFA1990.pdf"), "IRFA1990");
  assert.equal(fileNameStem("my.card.PDF"), "my.card");
});
check("isPdfPasswordError recognises pdf.js error only", () => {
  assert.ok(isPdfPasswordError(pwError()));
  assert.ok(!isPdfPasswordError(new Error("Invalid PDF structure")));
});
await acheck("unprotected PDF opens with no password ask", async () => {
  let asked = false;
  const r = await openWithPasswordFlow({
    fileName: "plain.pdf",
    open: async () => "doc",
    isPasswordError: isPdfPasswordError,
    askPassword: async () => { asked = true; return null; },
  });
  assert.deepEqual([r.doc, r.source, asked], ["doc", "none", false]);
});
await acheck("filename-as-password opens automatically", async () => {
  const tried = [];
  const r = await openWithPasswordFlow({
    fileName: "IRFA1990.pdf",
    open: async (pw) => { tried.push(pw); if (pw !== "IRFA1990") throw pwError(); return "doc"; },
    isPasswordError: isPdfPasswordError,
    askPassword: async () => { throw new Error("must not ask"); },
  });
  assert.deepEqual([r.source, tried], ["filename", [undefined, "IRFA1990"]]);
});
await acheck("wrong filename password -> prompt says wrong -> typed opens", async () => {
  const whys = [];
  const r = await openWithPasswordFlow({
    fileName: "aadhaar-download.pdf",
    open: async (pw) => { if (pw !== "DUMM2000") throw pwError(); return "doc"; },
    isPasswordError: isPdfPasswordError,
    askPassword: async (why) => { whys.push(why); return "DUMM2000"; },
  });
  assert.deepEqual([r.source, whys], ["typed", ["filename-wrong"]]);
});
await acheck("wrong typed password re-prompts, cancel throws", async () => {
  const answers = ["WRONG", null];
  const whys = [];
  await assert.rejects(openWithPasswordFlow({
    fileName: "some-file.pdf",
    open: async () => { throw pwError(); },
    isPasswordError: isPdfPasswordError,
    askPassword: async (why) => { whys.push(why); return answers.shift(); },
  }), /password-cancelled/);
  assert.deepEqual(whys, ["filename-wrong", "typed-wrong"]);
});
await acheck("corrupt file error is not treated as password", async () => {
  await assert.rejects(openWithPasswordFlow({
    fileName: "bad.pdf",
    open: async () => { throw new Error("Invalid PDF structure"); },
    isPasswordError: isPdfPasswordError,
    askPassword: async () => "x",
  }), /Invalid PDF/);
});

/* ---- mouse positioning, fold line, cut marks ---- */
check("drag offset moves front+back together, join stays fitted", () => {
  const { placements } = layoutSheets([
    card("a", "dl", { offsetMm: { x: 5, y: 12 } })]);
  assert.deepEqual([placements[0].xMm, placements[0].yMm], [20, 22]);
  assert.equal(placements[1].xMm, placements[0].xMm + placements[0].wMm);
  assert.equal(placements[0].hMm, placements[1].hMm);
});
check("snapOffsetMm snaps near auto position, leaves real moves", () => {
  assert.deepEqual(snapOffsetMm({ x: 1.2, y: -1.5 }), { x: 0, y: 0 });
  assert.deepEqual(snapOffsetMm({ x: 4, y: 0.4 }), { x: 4, y: 0 });
});
check("clampOffsetMm keeps the pair on the A4 sheet", () => {
  const base = { xMm: 15, yMm: 10, wMm: 180, hMm: 57.1 };
  assert.deepEqual(clampOffsetMm({ x: 100, y: 500 }, base),
    { x: 15, y: 297 - 10 - 57.1 });
  assert.deepEqual(clampOffsetMm({ x: -100, y: -50 }, base), { x: -15, y: -10 });
});
check("fold line: single centre line at front/back join", () => {
  const { placements } = layoutSheets([card("a", "dl")]);
  const lines = foldLines(placements);
  assert.equal(lines.length, 1);
  assert.deepEqual([lines[0].xMm, lines[0].yMm, lines[0].lengthMm], [105, 10, 57.1]);
});
check("fold line follows a dragged pair", () => {
  const { placements } = layoutSheets([
    card("a", "dl", { offsetMm: { x: -5, y: 20 } })]);
  assert.deepEqual([foldLines(placements)[0].xMm, foldLines(placements)[0].yMm],
    [100, 30]);
});
check("fold line: eAadhaar strip centre, none for UHID/front-only", () => {
  const strip = layoutSheets([card("a", "aadhaar", { hasBack: false })]).placements;
  assert.equal(foldLines(strip)[0].xMm, 105);
  const uhid = layoutSheets([card("u", "uhid", { hasBack: false })]).placements;
  assert.equal(foldLines(uhid).length, 0);
  const frontOnly = layoutSheets([card("r", "rc", { hasBack: false })]).placements;
  assert.equal(foldLines(frontOnly).length, 0);
});
check("cardBoxes: pair is one box (single border rectangle)", () => {
  const { placements } = layoutSheets([card("a", "dl")]);
  const boxes = cardBoxes(placements);
  assert.equal(boxes.length, 1);
  assert.deepEqual([boxes[0].xMm, boxes[0].wMm, boxes[0].sides],
    [15, 180, ["front", "back"]]);
});
check("cut marks: 8 light ticks outside pair corners, clipped to sheet", () => {
  const { placements } = layoutSheets([card("a", "dl")]);
  const segs = cutMarkSegments(placements);
  assert.equal(segs.length, 8);
  // top-left horizontal tick sits left of the box, on the top edge line
  assert.deepEqual([segs[0].x1Mm, segs[0].y1Mm, segs[0].x2Mm], [9.5, 10, 13.5]);
  assert.ok(segs.every((g) =>
    g.x1Mm >= 0 && g.x2Mm <= 210 && g.y1Mm >= 0 && g.y2Mm <= 297));
  // no segment crosses into the card box interior
  assert.ok(segs.every((g) =>
    Math.max(g.x1Mm, g.x2Mm) <= 15 || Math.min(g.x1Mm, g.x2Mm) >= 195 ||
    Math.max(g.y1Mm, g.y2Mm) <= 10 || Math.min(g.y1Mm, g.y2Mm) >= 67.1));
});

/* ---- separate Front / Back upload pairing ---- */
const side = (fileName, kind, pageCount = 1) => ({ fileName, kind, pageCount });
check("separate image front + image back pair into one card", () => {
  let pair = emptySeparatePair();
  assert.equal(separatePairStatus(pair), "empty");
  pair = setSeparateSide(pair, "front", side("scan-front.jpg", "image"));
  assert.equal(separatePairStatus(pair), "front-only");
  pair = setSeparateSide(pair, "back", side("scan-back.jpg", "image"));
  assert.equal(separatePairStatus(pair), "paired");
  assert.deepEqual([pair.front.fileName, pair.back.fileName],
    ["scan-front.jpg", "scan-back.jpg"]);
});
check("separate PDF front + image back pair; back-first is back-only", () => {
  let pair = setSeparateSide(emptySeparatePair(), "back",
    side("back.png", "image"));
  assert.equal(separatePairStatus(pair), "back-only");
  pair = setSeparateSide(pair, "front", side("front.pdf", "pdf", 2));
  assert.equal(separatePairStatus(pair), "paired");
  assert.equal(pair.front.kind, "pdf");
});
check("sideFileKind: pdf by extension/mime, else image", () => {
  assert.equal(sideFileKind("card.PDF"), "pdf");
  assert.equal(sideFileKind("card", "application/pdf"), "pdf");
  assert.equal(sideFileKind("scan.jpg", "image/jpeg"), "image");
  assert.equal(sideFileKind("scan.png"), "image");
});
check("replace side swaps only that side file", () => {
  let pair = setSeparateSide(emptySeparatePair(), "front",
    side("old-front.jpg", "image"));
  pair = setSeparateSide(pair, "back", side("back.jpg", "image"));
  pair = setSeparateSide(pair, "front", side("new-front.jpg", "image"));
  assert.deepEqual([pair.front.fileName, pair.back.fileName],
    ["new-front.jpg", "back.jpg"]);
  pair = setSeparateSide(pair, "back", side("new-back.pdf", "pdf"));
  assert.deepEqual([pair.front.fileName, pair.back.fileName],
    ["new-front.jpg", "new-back.pdf"]);
});
check("remove back = front-only (back optional/blank); remove front promotes back", () => {
  let pair = setSeparateSide(emptySeparatePair(), "front",
    side("front.jpg", "image"));
  pair = setSeparateSide(pair, "back", side("back.jpg", "image"));
  assert.equal(separatePairStatus(removeSeparateSide(pair, "back")), "front-only");
  const promoted = removeSeparateSide(pair, "front");
  assert.equal(separatePairStatus(promoted), "front-only");
  assert.equal(promoted.front.fileName, "back.jpg");
  assert.equal(promoted.back, null);
});
check("separate layout: eAadhaar/UHID become fitted strip pair, size kept", () => {
  const aadhaar = separateLayoutPreset(presetById("aadhaar"));
  assert.deepEqual([aadhaar.layout, aadhaar.sideWmm, aadhaar.sideHmm],
    ["strip", 90, 56.3]);
  const uhid = separateLayoutPreset(presetById("uhid"));
  assert.deepEqual([uhid.layout, uhid.sideWmm, uhid.sideHmm], ["strip", 90, 54.4]);
  assert.equal(separateLayoutPreset(presetById("dl")), presetById("dl"));
  // paired separate card lays out front+back with one fold line
  const { placements } = layoutSheets([{
    id: "s", preset: aadhaar, frontAspect: 1.6, hasBack: true,
    orientation: "horizontal",
  }]);
  assert.deepEqual(placements.map((p) => p.side), ["front", "back"]);
  assert.equal(placements[1].xMm, placements[0].xMm + 90);
  assert.equal(foldLines(placements).length, 1);
});
check("separate front-only (back missing) places single side, no fold line", () => {
  const { placements } = layoutSheets([{
    id: "s", preset: separateLayoutPreset(presetById("misc")),
    frontAspect: 1.6, hasBack: false, orientation: "horizontal",
  }]);
  assert.equal(placements.length, 1);
  assert.equal(foldLines(placements).length, 0);
});

console.log(`\n${passed} lamination tests passed`);
