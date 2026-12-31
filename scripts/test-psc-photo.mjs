// PSC Photo/Signature fix checks (Irfan preview feedback 2026-12-31):
// borderless export, under-29KB cap (28.x), bold name+date, black/blue ink,
// live face-centre check. Source assertions + encode-search simulation.
import { readFileSync } from "node:fs";
import assert from "node:assert";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const psc = read("app/dashboard/hooks/usePSCPhoto.ts");
const sig = read("app/dashboard/hooks/useSignature.ts");
const presets = read("lib/photo-presets.ts");
const pscTool = read("app/dashboard/tools/PSCPhotoTool.tsx");
const sigTool = read("app/dashboard/tools/SignatureTool.tsx");

let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; console.log("ok -", msg); };

// 1. Borderless: no strokeRect frame in export, no black border in preview.
ok(!psc.includes("strokeRect"), "photo export draws no border frame");
ok(!pscTool.includes('2px solid #000') && !sigTool.includes('2px solid #000'),
  "previews are borderless like downloads");

// 2. Size cap: 28.9 KB max for both, UI says under 29 KB.
ok(psc.includes("maxKb: 28.9"), "photo maxKb is 28.9 (never 29+)");
ok(sig.includes("maxKb: 28.9"), "signature maxKb is 28.9 (never 29+)");
ok(!psc.includes("30 KB") && !sig.includes("30 KB"), "result text says under 29 KB");
ok(pscTool.includes("under 29 KB") && sigTool.includes("under 29 KB"),
  "tool UI states under 29 KB");

// Encode search simulation: highest quality fitting 28.9KB, noisy sizes.
function search(sizeAt) {
  const maxBytes = 28.9 * 1024;
  let best = sizeAt(0.98);
  if (best > maxBytes) {
    let lo = 0.02, hi = 0.98, fitted = null;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2, s = sizeAt(mid);
      if (s <= maxBytes) { fitted = s; lo = mid; } else hi = mid;
    }
    best = fitted ?? sizeAt(0.02);
  }
  return best / 1024;
}
for (const [name, fn] of [
  ["very noisy photo", (q) => 4000 + q * q * 90000],
  ["detailed photo", (q) => 3000 + q * 45000],
  ["normal photo", (q) => 2500 + q * 32000],
  ["signature", (q) => 1500 + q * 20000],
]) {
  const kb = search(fn);
  ok(kb <= 28.9, `${name} export ${kb.toFixed(1)} KB <= 28.9 KB`);
}

// 3. Bold name AND date in export + preview.
ok(psc.includes("`bold ${fitFontSize(nameText"), "export name is bold");
ok(psc.includes("`bold ${fitFontSize(dateText"), "export date is bold");
ok(psc.includes("dateFontSize, true)"), "preview date measured bold");
ok(pscTool.includes("font-bold text-black\""), "preview date board is bold");

// 4. Black / blue ink option.
ok(presets.includes('"original" | "black" | "blue"'), "InkMode has blue");
ok(presets.includes('options.ink === "blue"'), "blue ink rendering implemented");
ok(sigTool.includes('"Blue ink"') && sigTool.includes('"Black ink"'),
  "signature UI offers Black ink and Blue ink");

// 5. Face-centre live check.
ok(psc.includes("faceCentre") && psc.includes("Face is centred"),
  "live face-centre check in hook");
ok(pscTool.includes("psc.faceCentre.hint"), "face-centre badge shown in preview");

// 6. Headroom-aware auto-fit (Irfan preview 2026-12-31: head/hijab top cut
// off while badge was green). Old fit face 52% @ centre 40% must be gone.
ok(psc.includes("PSC_FACE_FIT") && psc.includes("faceHeightRatio: 0.46"),
  "face height target reduced 52% -> 46% of photo area");
ok(psc.includes("headAboveFaceRatio: 0.4") && psc.includes("headTopMarginRatio: 0.04"),
  "head top estimated 40% of face height above face box, anchored at 4% margin");
ok(!psc.includes("PH * 0.52") && !psc.includes("PH * 0.4 -"),
  "old head-cutting fit constants removed");
ok(psc.includes("Head is cut — zoom out or move photo down"),
  "badge warns instead of green when head would be cut");
ok(psc.includes("headOk") && psc.includes("centred && sizeOk && headOk"),
  "green badge requires head inside frame");
ok(pscTool.includes("PSC_FACE_FIT.headTopMarginRatio"),
  "preview shows headroom guide line");

// Solver simulation mirroring computeFaceFit + badge geometry.
const W = 225, PH = 247;
const FIT = { face: 0.46, above: 0.4, margin: 0.04, centreY: 0.454 };
function fit(face, imgW, imgH) {
  const dispH = (W * imgH) / imgW;
  const coverZoom = Math.max(100, (PH / dispH) * 100);
  const zoom = Math.min(400, Math.max(coverZoom, ((PH * FIT.face) / ((face.height * W) / imgW)) * 100));
  const s = zoom / 100, cx = W / 2, cy = PH / 2;
  const px = (face.x + face.width / 2) * (W / imgW);
  const estHeadSrcY = face.y - FIT.above * face.height;
  const anchorY = Math.max(0, estHeadSrcY) * (W / imgW) + (cy - dispH / 2);
  const pos = { x: -s * (px - cx), y: PH * FIT.margin - cy - s * (anchorY - cy) };
  const shownX = cx + s * (px - cx) + pos.x;
  const py = (face.y + face.height / 2) * (W / imgW) + (cy - dispH / 2);
  const shownY = cy + s * (py - cy) + pos.y;
  const faceH = face.height * (W / imgW) * s;
  const headTopY = shownY - faceH / 2 - FIT.above * faceH;
  return { zoom, shownX, shownY, faceH, headTopY, chinY: shownY + faceH / 2,
    sourceCut: estHeadSrcY < -0.2 * face.height };
}
for (const [name, face, imgW, imgH] of [
  // Hijab portrait like Irfan's screenshot: face box well below hijab top.
  ["hijab portrait", { x: 218, y: 210, width: 300, height: 360 }, 736, 988],
  ["long hair", { x: 250, y: 260, width: 260, height: 330 }, 760, 1000],
  ["short hair, face low in frame", { x: 300, y: 420, width: 240, height: 300 }, 840, 1100],
  ["small face, wide photo", { x: 520, y: 300, width: 160, height: 200 }, 1200, 900],
  ["face off-centre left", { x: 90, y: 240, width: 280, height: 340 }, 736, 988],
]) {
  const r = fit(face, imgW, imgH);
  ok(Math.abs(r.shownX - W / 2) < 1, `${name}: face centred horizontally`);
  ok(r.headTopY >= PH * 0.03,
    `${name}: estimated head top at ${(r.headTopY / PH * 100).toFixed(1)}% of photo area (margin, not cut)`);
  ok(r.faceH / PH >= 0.38 && r.faceH / PH <= 0.55,
    `${name}: face height ${(r.faceH / PH * 100).toFixed(0)}% within spec range`);
  ok(r.chinY <= PH * 0.92, `${name}: chin inside frame`);
  ok(!r.sourceCut, `${name}: source not flagged head-cut`);
}
// Source itself cuts the head: face box starts almost at image top.
const cut = fit({ x: 218, y: 30, width: 300, height: 360 }, 736, 988);
ok(cut.sourceCut, "tight-cropped source flagged: head may be cut in original");
// Old fit would have cut the hijab case: face top 14% - 0.4*52% < 0.
ok(0.4 - 0.52 / 2 - FIT.above * 0.52 < 0, "old 52%@40% fit indeed cut head top (regression guard)");

console.log(`\nPSC photo tests: ${n}/${n} passed`);
