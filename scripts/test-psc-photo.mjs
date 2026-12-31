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

console.log(`\nPSC photo tests: ${n}/${n} passed`);
