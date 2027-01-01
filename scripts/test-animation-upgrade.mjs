/* Animation upgrade contract tests (2027-01-01): the 6 reel
   animations exist site-wide and honour Off/Soft/reduced-motion.
   Static checks only — no server, no data. */
import { readFileSync, existsSync } from "node:fs";
import assert from "node:assert";
import {
  DEFAULT_APPEARANCE,
  buildCache,
  isAnimationOffForPath,
  normalizeAppearance,
} from "../lib/appearance-themes.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

const css = read("app/animation-upgrade.css");
const manager = read("app/components/RevealManager.tsx");
const home = read("app/page.tsx");
const login = read("app/login/page.tsx");
const settings = read("app/dashboard/settings/page.tsx");
const layout = read("app/layout.tsx");

check("shared CSS imported once in root layout", () => {
  assert.equal(layout.split("animation-upgrade.css").length - 1, 1);
});
check("micro interactions: button press, input glow, checkbox spring", () => {
  assert.match(css, /button:not\(:disabled\):active \{ transform: scale\(0\.97\)/);
  assert.match(css, /input:focus-visible/);
  assert.match(css, /checkbox.*:checked.*scale\(1\.12\)/s);
});
check("hover card utility is touch-safe", () => {
  assert.match(css, /@media \(hover: hover\) and \(pointer: fine\)[\s\S]*\.anim-card-hover:hover/);
});
check("pixel reveal CSS + manager overlay, full intensity only", () => {
  assert.match(css, /\.pixel-reveal-overlay/);
  assert.match(manager, /pixelReveal/);
  assert.match(manager, /intensity\(\) !== "full"/);
  assert.ok((home.match(/data-reveal="pixel"/g) || []).length >= 3, "homepage pixel sections");
  assert.match(login, /data-reveal="pixel"/);
});
check("parallax manager: rAF + IntersectionObserver + soft half", () => {
  assert.match(manager, /data-parallax/);
  assert.match(manager, /requestAnimationFrame\(applyParallax\)/);
  assert.match(manager, /intensity\(\) === "soft" \? 0\.5 : 1/);
  assert.match(login, /data-parallax=/);
});
check("homepage hero parallax respects admin intensity (no visitor toggle)", () => {
  assert.doesNotMatch(home, /akshaya-animation/);
  assert.match(home, /animIntensity === "off"/);
  assert.match(home, /animIntensity === "soft" \? 0\.5 : 1/);
});
check("off intensity kills new effects", () => {
  assert.match(css, /html\[data-anim-intensity="off"\] \[data-reveal\]/);
  assert.match(css, /html\[data-anim-intensity="off"\] \.pixel-reveal-overlay \{ display: none/);
  assert.match(css, /html\[data-anim-intensity="off"\] \[data-tool-card\]/);
  assert.match(manager, /motionAllowed/);
});
check("reduced motion kills new effects", () => {
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*\.pixel-reveal-overlay \{ display: none !important/);
});
check("print never animated / hidden", () => {
  assert.match(css, /@media print \{[\s\S]*\[data-reveal\] \{ opacity: 1 !important/);
});
check("loader skeleton: dashboard loading + tool opening", () => {
  assert.ok(existsSync(new URL("../app/dashboard/loading.tsx", import.meta.url)));
  assert.match(read("app/dashboard/loading.tsx"), /anim-skeleton/);
  assert.match(read("app/components/StaffToolPage.tsx"), /anim-skeleton/);
  assert.match(css, /@keyframes animShimmer/);
});
check("settings cards staggered reveal", () => {
  assert.match(settings, /data-reveal/);
  assert.match(settings, /--reveal-delay/);
});
check("no heavy animation library added", () => {
  const pkg = JSON.parse(read("package.json"));
  for (const banned of ["framer-motion", "gsap", "motion", "animejs"]) {
    assert.ok(!pkg.dependencies[banned], banned);
  }
});

check("defaults: homepage Full, staff Soft (Irfan 2027-01-01)", () => {
  assert.equal(DEFAULT_APPEARANCE.home.animation, "full");
  assert.equal(DEFAULT_APPEARANCE.staff.animation, "soft");
  const cache = buildCache(DEFAULT_APPEARANCE);
  assert.equal(cache.homeAnim, "full");
  assert.equal(cache.staffAnim, "soft");
  // No saved settings at all -> defaults reach the page.
  const fresh = normalizeAppearance({});
  assert.equal(fresh.home.animation, "full");
  assert.equal(fresh.staff.animation, "soft");
  // Saved appearance missing animation -> surface default fills in.
  const partial = normalizeAppearance({
    appearance: { home: { template: "trust-blue" }, staff: { template: "royal-violet" } },
  });
  assert.equal(partial.home.animation, "full");
  assert.equal(partial.staff.animation, "soft");
});
check("saved Theme Studio choice still wins over the new default", () => {
  const saved = normalizeAppearance({
    appearance: {
      home: { template: "trust-blue", animation: "soft" },
      staff: { template: "royal-violet", animation: "off" },
      customThemes: [],
    },
  });
  assert.equal(saved.home.animation, "soft", "admin-saved Soft not overwritten");
  assert.equal(saved.staff.animation, "off");
  const savedOff = normalizeAppearance({
    appearance: { home: { template: "trust-blue", animation: "off" } },
  });
  assert.equal(savedOff.home.animation, "off");
});
check("Theme Studio Reset returns to the surface default intensity", () => {
  const studio = read("app/dashboard/settings/AppearanceStudio.tsx");
  assert.match(studio, /animation: DEFAULT_APPEARANCE\[surface\]\.animation/);
});

check("no Animation ON/OFF button on customer homepage (Irfan 2027-01-01)", () => {
  assert.doesNotMatch(home, /AnimationToggle/);
  const festival = read("app/FestivalCelebration.tsx");
  assert.doesNotMatch(festival, /AnimationToggle|data-animation-toggle|akshaya-anim-toggle/);
  assert.doesNotMatch(festival, /Animation \{on \? "ON"/);
});
check("stale visitor OFF ignored on home, staff OFF still honoured", () => {
  // Old button saved "off": customer pages must not stay stuck OFF.
  assert.equal(isAnimationOffForPath("/", "off"), false);
  assert.equal(isAnimationOffForPath("/print-station/customer", "off"), false);
  assert.equal(isAnimationOffForPath("/customer-forms", "off"), false);
  // Staff surface unchanged.
  assert.equal(isAnimationOffForPath("/dashboard", "off"), true);
  assert.equal(isAnimationOffForPath("/login", "off"), true);
  assert.equal(isAnimationOffForPath("/dashboard", "on"), false);
  assert.equal(isAnimationOffForPath("/dashboard", null), false);
  // Reveal arming + manager are surface-aware too.
  assert.match(layout, /dataset\.surface==='staff'/);
  assert.match(manager, /isAnimationOffForPath/);
});

console.log(`\n${passed}/17 animation-upgrade tests passed`);
