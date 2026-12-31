// Photo Studio exam presets (official specs researched 31 Dec 2026) +
// PSC-style face checks. Imports the real preset table/geometry from
// lib/photo-presets.ts (Node type-stripping), simulates the KB encode
// search, and asserts the UI/hook wiring by source.
import { readFileSync } from "node:fs";
import assert from "node:assert";
import {
  PHOTO_PRESETS,
  presetById,
  computePresetFaceFit,
  assessFaceInCrop,
  faceCentreYRatio,
  encodeCapKb,
  padTargetBytes,
  KB_SAFETY_MARGIN_KB,
} from "../lib/photo-presets.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const hook = read("app/dashboard/hooks/useCropResize.ts");
const tool = read("app/dashboard/tools/CropResizeTool.tsx");
const features = read("lib/site-features.ts");

let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; console.log("ok -", msg); };

// 1. Official spec table: id -> [labelPart, w, h, minKb, maxKb, dpi]
const SPECS = {
  "custom": ["Custom", 800, 600, 20, 200, 300],
  "uti-pan-photo": ["UTI PAN Photo", 213, 213, 0, 30, 300],
  "uti-pan-signature": ["UTI PAN Signature", 400, 200, 0, 60, 600],
  "nsdl-pan-photo": ["Protean (NSDL) PAN Photo", 197, 276, 0, 20, 200],
  "nsdl-pan-signature": ["Protean (NSDL) PAN Signature", 354, 157, 0, 10, 200],
  "upsc-photo": ["UPSC Photo", 413, 531, 20, 200, 300],
  "upsc-signature": ["UPSC Signature", 400, 500, 20, 100, 300],
  "dl-photo": ["Driving Licence Photo", 420, 525, 10, 20, 300],
  "dl-signature": ["Driving Licence Signature", 256, 64, 10, 20, 300],
  "ssc-photo": ["SSC Photo", 200, 230, 20, 50, 300],
  "ssc-signature": ["SSC Signature", 709, 236, 10, 20, 300],
  "rrb-photo": ["Railway RRB Photo", 350, 450, 20, 50, 300],
  "rrb-signature": ["Railway RRB Signature", 350, 200, 30, 49, 300],
  "neet-photo": ["NEET Photo", 413, 531, 10, 200, 300],
  "neet-signature": ["NEET Signature", 350, 150, 10, 100, 300],
  "jee-photo": ["JEE Main Photo", 413, 531, 10, 200, 300],
  "jee-signature": ["JEE Main Signature", 350, 150, 10, 100, 300],
  "ibps-photo": ["IBPS Photo", 200, 230, 20, 50, 300],
  "ibps-signature": ["IBPS Signature", 140, 60, 10, 20, 300],
};
ok(PHOTO_PRESETS.length === Object.keys(SPECS).length,
  `preset count ${PHOTO_PRESETS.length} matches spec table`);
for (const [id, [label, w, h, minKb, maxKb, dpi]] of Object.entries(SPECS)) {
  const p = presetById(id);
  ok(p.id === id && p.label.includes(label) && p.width === w && p.height === h &&
     p.minKb === minKb && p.maxKb === maxKb && p.dpi === dpi,
    `${id}: ${p.label} ${w}x${h} ${minKb}-${maxKb}KB ${dpi}dpi`);
  ok(typeof p.guidance === "string" && p.guidance.length > 20, `${id}: guidance text present`);
  if (p.kind === "signature") ok(!p.faceTarget, `${id}: signature has no face target/badge`);
  if (p.kind === "photo") ok(Boolean(p.faceTarget), `${id}: photo has face target`);
}

// Guidance specifics that must never regress.
ok(/THREE signatures/.test(presetById("upsc-signature").guidance) &&
   presetById("upsc-signature").guidanceAlert === true,
  "UPSC signature: three stacked signatures, amber alert");
ok(presetById("upsc-photo").filename === "photo.jpg" &&
   presetById("upsc-signature").filename === "signature.jpg",
  "UPSC filenames photo.jpg / signature.jpg");
ok(/live photo/i.test(presetById("upsc-photo").guidance) &&
   /ears visible/.test(presetById("upsc-photo").guidance),
  "UPSC photo: live-photo match + ears guidance");
for (const id of ["uti-pan-photo", "nsdl-pan-photo", "upsc-photo", "dl-photo", "neet-photo", "jee-photo"]) {
  ok(/No name\/date/.test(presetById(id).guidance), `${id}: guidance says no name/date band`);
}
ok(presetById("ssc-photo").liveOnly === true &&
   /LIVE inside the form/.test(presetById("ssc-photo").guidance) &&
   /never photograph a printed photo/.test(presetById("ssc-photo").guidance) &&
   /legacy/i.test(presetById("ssc-photo").label),
  "SSC photo: live-capture only, legacy size clearly labelled");
ok(presetById("rrb-photo").liveOnly === true &&
   /verify the CEN/i.test(presetById("rrb-photo").guidance) &&
   /dark dress/.test(presetById("rrb-photo").guidance),
  "RRB photo: live-capture only, legacy size, verify CEN");
ok(/80%/.test(presetById("ssc-signature").guidance), "SSC signature: fill >=80% guidance");
ok(/capital letters are rejected/.test(presetById("rrb-signature").guidance) &&
   /not capital letters/.test(presetById("ibps-signature").guidance),
  "RRB/IBPS signature: running hand, not capitals");
ok(/Colour photo only/.test(presetById("jee-photo").guidance) &&
   /Colour or black-and-white/.test(presetById("neet-photo").guidance),
  "JEE colour-only vs NEET colour-or-B/W guidance");

// 2. KB range: safety cap + padding, then encode-search simulation.
ok(KB_SAFETY_MARGIN_KB >= 0.1 && KB_SAFETY_MARGIN_KB <= 0.5, "safety margin 0.1-0.5 KB");
ok(encodeCapKb(10, 20) === 20 - KB_SAFETY_MARGIN_KB, "cap = max - margin");
ok(encodeCapKb(20, 20) === 20, "cap never below min (min == max)");
ok(encodeCapKb(0, 0) === 0, "no max = no cap");
ok(padTargetBytes(10, 20) === 10 * 1024 + 64, "pad a hair over min");
ok(padTargetBytes(20, 20) === 20 * 1024, "pad never over max (min == max)");

function encodeSim(minKb, maxKb, sizeAt) {
  const minBytes = minKb * 1024;
  const capBytes = encodeCapKb(minKb, maxKb) * 1024;
  let best = sizeAt(0.98);
  if (best > capBytes) {
    let lo = 0.02, hi = 0.98, fitted = null;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2, s = sizeAt(mid);
      if (s <= capBytes) { fitted = s; lo = mid; } else hi = mid;
    }
    best = fitted ?? sizeAt(0.02);
  }
  if (best < minBytes) best = padTargetBytes(minKb, maxKb);
  return best / 1024;
}
const CURVES = [
  ["noisy photo", (q) => 4000 + q * q * 140000],
  ["detailed photo", (q) => 3000 + q * 60000],
  ["normal photo", (q) => 2500 + q * 35000],
  ["flat white signature", (q) => 900 + q * 2500],
  ["bold signature", (q) => 1500 + q * 30000],
];
for (const p of PHOTO_PRESETS.filter((x) => x.minKb > 0)) {
  for (const [name, fn] of CURVES) {
    const kb = encodeSim(p.minKb, p.maxKb, fn);
    ok(kb >= p.minKb && kb <= p.maxKb,
      `${p.id} + ${name}: export ${kb.toFixed(2)} KB inside ${p.minKb}-${p.maxKb}`);
  }
}
for (const p of PHOTO_PRESETS.filter((x) => x.minKb === 0)) {
  const kb = encodeSim(p.minKb, p.maxKb, CURVES[0][1]);
  ok(kb <= p.maxKb - KB_SAFETY_MARGIN_KB + 0.001,
    `${p.id}: noisy export ${kb.toFixed(2)} KB under max ${p.maxKb} with margin`);
}

// 3. Face-fit geometry per preset target.
const FACES = [
  ["portrait", { x: 190, y: 150, width: 220, height: 270 }, 600, 750],
  ["hijab portrait", { x: 218, y: 210, width: 300, height: 360 }, 736, 988],
  ["face off-centre left", { x: 90, y: 240, width: 280, height: 340 }, 736, 988],
  ["small face, wide photo", { x: 520, y: 300, width: 160, height: 200 }, 1200, 900],
  ["face low in frame", { x: 300, y: 420, width: 240, height: 300 }, 840, 1100],
];
for (const p of PHOTO_PRESETS.filter((x) => x.faceTarget)) {
  for (const [name, face, imgW, imgH] of FACES) {
    const fit = computePresetFaceFit(face, imgW, imgH, p.width / p.height, p.faceTarget);
    const check = assessFaceInCrop(face, imgW, imgH, fit.crop, p.faceTarget);
    // Zoom clamp (100-400) can stop an exact fit for tiny/huge faces;
    // head must still never be cut and face must be centred.
    ok(check.headTopRatio >= 0.015, `${p.id} + ${name}: head top never cut after fit`);
    ok(check.headOk || (fit.zoom === 100 && !check.ok),
      `${p.id} + ${name}: head inside frame after fit (or frame-limited warning)`);
    // Zoom 100 = crop already covers the frame (e.g. landscape Custom
    // crop of a portrait photo): centre target may be unreachable and
    // the badge must warn instead of showing green.
    const atEdge = fit.crop.x <= 0.001 || fit.crop.x + fit.crop.w >= 0.999 ||
      fit.crop.y <= 0.001 || fit.crop.y + fit.crop.h >= 0.999;
    ok(check.centred || ((fit.zoom === 100 || atEdge) && !check.ok),
      `${p.id} + ${name}: face centred after fit (or frame/edge-limited warning)`);
    if (fit.zoom > 100 && fit.zoom < 400 && check.centred && check.headOk) {
      ok(check.ok && check.hint === "✓ Face is centred",
        `${p.id} + ${name}: badge green after fit (face ${(check.faceHeightRatio * 100).toFixed(0)}% of crop)`);
    }
  }
}
// Official coverage translation: full head (face + 40% allowance).
ok(Math.abs(presetById("upsc-photo").faceTarget.faceHeightRatio * 1.4 - 0.75) < 0.02,
  "UPSC face target = ~75% full-head coverage");
ok(Math.abs(presetById("neet-photo").faceTarget.faceHeightRatio * 1.4 - 0.8) < 0.02,
  "NEET/JEE face target = ~80% full-head coverage");
ok(Math.abs(faceCentreYRatio(presetById("custom").faceTarget) - 0.454) < 0.001,
  "generic target keeps PSC centre 45.4%");

// Badge warnings.
{
  const p = presetById("neet-photo");
  const face = { x: 190, y: 150, width: 220, height: 270 };
  const fit = computePresetFaceFit(face, 600, 750, p.width / p.height, p.faceTarget);
  const zoomed = { x: fit.crop.x + fit.crop.w * 0.25, y: fit.crop.y, w: fit.crop.w / 2, h: fit.crop.h / 2 };
  const cut = assessFaceInCrop(face, 600, 750, zoomed, p.faceTarget);
  ok(!cut.ok && /Head is cut|not centred|Face is big/.test(cut.hint), "over-zoomed crop warns, never green");
  const rotated = assessFaceInCrop(face, 600, 750, fit.crop, p.faceTarget, 12);
  ok(!rotated.ok && /Straighten/.test(rotated.hint), "rotated photo asks to straighten");
  const cutSource = assessFaceInCrop({ x: 190, y: 5, width: 220, height: 270 }, 600, 750, fit.crop, p.faceTarget);
  ok(!cutSource.ok && /original photo|Head is cut/.test(cutSource.hint), "head cut in source photo warns");
}

// 4. Hook/UI wiring.
ok(hook.includes("assessFaceInCrop") && hook.includes("computePresetFaceFit"),
  "hook uses shared face fit + live check");
ok(hook.includes('mode === "photo" && faceInfo && preset.faceTarget'),
  "face badge only in photo mode with a face target (never signatures)");
ok(hook.includes("detectAndFitRef.current(dataUrl"), "face auto-detected on upload");
ok(hook.includes("preset.filename") && hook.includes("legacy-"),
  "download uses portal filename / legacy filename");
ok(tool.includes("tool.preset.guidance") && tool.includes("guidanceAlert"),
  "guidance box shown, amber for alerts");
ok(tool.includes("tool.faceCheck.hint") && tool.includes("Fit face (AI)"),
  "live face badge + Fit face button in UI");
ok(tool.includes("live capture in form"), "legacy download button labelled live capture");
ok(features.includes('id: "photo-studio"'),
  "presets live inside existing Photo Studio feature (no new permission id)");

console.log(`\n${n} checks passed`);
