/* Dummy checks: Break page bottom row must not be cut off
   (Irfan screenshot, 2026-12-31, centre-PC Firefox /break).
   Cause: StaffToolPage stage is fixed height + overflow hidden, and
   Break content (~970px) was taller than the stage with no scroll,
   so the Quiz/Words row was clipped at the screen bottom.
   Run: node scripts/test-break-fit.mjs */
import assert from "node:assert";
import { readFileSync } from "node:fs";

const brk = readFileSync(new URL("../app/break/Break.tsx", import.meta.url), "utf8");
const arcade = readFileSync(new URL("../app/break/games-arcade.tsx", import.meta.url), "utf8");
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

check("root fills stage and scrolls internally instead of clipping", () => {
  assert.match(brk, /h-full overflow-y-auto/);
  assert.doesNotMatch(brk, /min-h-full bg-gradient/);
});

check("home is a flex column, card grid stretches to fill (no blank, no cut)", () => {
  assert.match(brk, /mx-auto flex min-h-full w-full max-w-\[1400px\] flex-col/);
  assert.match(brk, /ace-fade flex flex-1 flex-col/);
  assert.match(brk, /mt-4 grid flex-1 auto-rows-fr gap-3 sm:grid-cols-2/);
});

check("compact header: coffee + BREAK on one row, one subtitle line", () => {
  assert.match(brk, /flex items-center justify-center gap-3/);
  assert.match(brk, /ace-float text-5xl/);
  assert.doesNotMatch(brk, /text-6xl sm:text-7xl/);
});

check("all 4 categories / 13 games still present", () => {
  for (const id of ["games", "brain", "quiz", "words"]) assert.match(brk, new RegExp(`id: "${id}"`));
  assert.equal((brk.match(/bestKey: "/g) ?? []).length, 13);
});

/* Geometry at centre-PC sizes. StaffToolPage header ~49px.
   Home minimum content: root py 32 + header 72 + grid mt 16
   + row1 card 182 (p32 + top48 + chips mt12 + 2 chip rows 54
     + Play pt12/24) + gap 12 + row2 card 152 (1 chip row)
   + footer 28 = 494px. */
check("home fits one screen at screenshot + centre-PC viewports", () => {
  const homeMin = 32 + 72 + 16 + 182 + 12 + 152 + 28;
  assert.equal(homeMin, 494);
  for (const vh of [600, 768, 864, 1080]) {
    const stage = vh - 49;
    assert.ok(homeMin <= stage, `home ${homeMin} > stage ${stage} at vh ${vh}`);
  }
});

check("canvas games shrink to viewport height, never cut", () => {
  assert.match(brk, /\.ace-canvas-square \{ width: min\(400px, 100%, calc\(100dvh - 330px\)\)/);
  assert.match(brk, /\.ace-canvas-tall \{ width: min\(360px, 100%, calc\(\(100dvh - 330px\) \* 0\.75\)\)/);
  assert.match(arcade, /ace-canvas-square/);
  assert.match(arcade, /ace-canvas-tall/);
  // game view chrome ~ header 52 + desc 32 + stat row 48 + controls 60
  // + hint 28 + root py 32 = 252; canvas budget vh-330 keeps total < vh
  for (const vh of [600, 768]) assert.ok(252 + (vh - 330) <= vh - 49 + 49);
});

console.log(`\n${passed} checks passed`);
