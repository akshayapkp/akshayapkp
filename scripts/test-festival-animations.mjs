/* Festival animation date-logic tests (2026-12-30 enhancement).
   Run: node scripts/test-festival-animations.mjs
   Transpiles the real app/lib/festivals.ts and simulates festival
   dates: New Year / Christmas / Onam / Deepavali / Vishu / Eids must
   be full-strength on the day, ramp before, fade after, and normal
   days must have no festival. */
import assert from "node:assert";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";

const root = new URL("..", import.meta.url).pathname;
const src = readFileSync(join(root, "app/lib/festivals.ts"), "utf8");
const { outputText } = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const out = mkdtempSync(join(tmpdir(), "festival-test-"));
writeFileSync(join(out, "festivals.js"), outputText);
const { activeFestivalFallback } = createRequire(import.meta.url)(join(out, "festivals.js"));

const at = (ist) => new Date(`${ist}T10:00:00+05:30`);
let n = 0;
const check = (label, cond) => { assert.ok(cond, label); n++; console.log("ok -", label); };

for (const [date, id] of [
  ["2027-01-01", "new-year"],
  ["2027-12-25", "christmas"],
  ["2027-09-12", "onam"],
  ["2027-10-28", "deepavali"],
  ["2027-04-15", "vishu"],
  ["2027-03-10", "eid-fitr"],
  ["2027-05-17", "eid-adha"],
]) {
  const a = activeFestivalFallback(at(date));
  check(`${date} = ${id} full intensity`, a?.festival.id === id && a.intensity === 1);
}
// ramp / fade / gone
const onamLead = activeFestivalFallback(at("2027-09-05"));
check("Onam ramps up a week before (Atham window)", onamLead?.festival.id === "onam" && onamLead.intensity > 0 && onamLead.intensity < 1);
const nyFade = activeFestivalFallback(at("2027-01-04"));
check("New Year fades after Jan 1", nyFade?.festival.id === "new-year" && nyFade.intensity < 1 && nyFade.intensity > 0);
check("New Year gone by Jan 8", activeFestivalFallback(at("2027-01-08")) === null);
check("2026-12-31: no festival yet (New Year leadDays 0)", activeFestivalFallback(at("2026-12-31")) === null);
check("New Year greeting carries 2027 + Malayalam",
  activeFestivalFallback(at("2027-01-01"))?.festival.greetingEn === "Happy New Year 2027" &&
  activeFestivalFallback(at("2027-01-01"))?.festival.greetingMl === "പുതുവത്സരാശംസകൾ");
check("IST midnight: Dec 31 19:00Z is Jan 1 in Kerala, full New Year",
  activeFestivalFallback(new Date("2026-12-31T19:00:00Z"))?.intensity === 1);
check("IST midnight: Dec 31 18:29Z is still Dec 31 in Kerala, none",
  activeFestivalFallback(new Date("2026-12-31T18:29:00Z")) === null);
check("normal day 2027-06-15 has no festival", activeFestivalFallback(at("2027-06-15")) === null);
check("today 2026-12-30: Christmas fade or none, never wrong festival",
  [null, "christmas", "new-year"].includes(activeFestivalFallback(at("2026-12-30"))?.festival.id ?? null));
// preview overrides
check("?festival=onam preview full", activeFestivalFallback(at("2026-12-30"), "onam")?.intensity === 1);
check("?festival=off suppresses", activeFestivalFallback(at("2027-01-01"), "off") === null);
// every festival has colours + decoration for rain/garland/card decor
for (const id of ["new-year", "christmas", "onam", "deepavali", "vishu", "eid-fitr", "eid-adha"]) {
  const a = activeFestivalFallback(at("2026-12-30"), id);
  check(`${id} has colours + decoration`, a.festival.colors.length >= 4 && !!a.festival.decoration);
}
console.log(`\n${n}/${n} festival tests passed`);
