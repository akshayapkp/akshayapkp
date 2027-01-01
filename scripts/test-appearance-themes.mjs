/* Dummy tests for Appearance Theme Studio templates (2026-12-30).
   Run: node scripts/test-appearance-themes.mjs
   Covers the 4 approved new themes (Soft Violet + accent variants,
   Velvet Room, Bluebird, Navy Sandal) alongside the existing 7. */
import assert from "node:assert";
import {
  APPEARANCE_TEMPLATES,
  DEFAULT_APPEARANCE,
  HOME_DEFAULT_TEMPLATE,
  STAFF_DEFAULT_TEMPLATE,
  buildCache,
  normalizeAppearance,
  relativeLuminance,
  resolvePalette,
  templateById,
} from "../lib/appearance-themes.ts";
import { sanitizePreference } from "../lib/user-preferences.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

const NEW_IDS = ["soft-violet", "velvet-room", "bluebird", "navy-sandal", "planner-cream", "glass-blue"];
const OLD_IDS = [
  "trust-blue", "royal-violet", "kerala-green", "ocean-teal",
  "sunset-marigold", "rose-magenta", "midnight-gold",
];

function contrast(a, b) {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

check("13 templates: existing 12 kept, Glass Blue added, defaults unchanged", () => {
  assert.equal(APPEARANCE_TEMPLATES.length, 13);
  for (const id of [...OLD_IDS, ...NEW_IDS]) assert.ok(templateById(id), id);
  assert.equal(HOME_DEFAULT_TEMPLATE, "trust-blue");
  assert.equal(STAFF_DEFAULT_TEMPLATE, "royal-violet");
  assert.equal(DEFAULT_APPEARANCE.home.template, "trust-blue");
  assert.equal(DEFAULT_APPEARANCE.staff.template, "royal-violet");
});

check("new palettes match the approved demo hex values", () => {
  const soft = templateById("soft-violet").palette;
  assert.equal(soft.primary, "#7c3aed");
  assert.equal(soft.background, "#fbf9ff");
  assert.equal(soft.sidebar, "#f1ebff");
  assert.equal(soft.ink, "#241243");
  assert.equal(templateById("velvet-room").palette.primary, "#6b587c");
  assert.equal(templateById("velvet-room").palette.gold, "#f3bf4c");
  assert.equal(templateById("bluebird").palette.primary, "#2d493b");
  assert.equal(templateById("bluebird").palette.background, "#faf5ea");
  assert.equal(templateById("navy-sandal").palette.primary, "#1b274a");
  assert.equal(templateById("navy-sandal").palette.sidebar, "#e7d7ba");
});

check("contrast AA: ink/muted on background+card, white on primary+accent", () => {
  for (const id of NEW_IDS) {
    const p = templateById(id).palette;
    for (const bg of [p.background, p.card]) {
      assert.ok(contrast(p.ink, bg) >= 4.5, `${id} ink on ${bg}: ${contrast(p.ink, bg).toFixed(2)}`);
      assert.ok(contrast(p.muted, bg) >= 4.5, `${id} muted on ${bg}: ${contrast(p.muted, bg).toFixed(2)}`);
    }
    assert.ok(contrast("#ffffff", p.primary) >= 4.5, `${id} white on primary`);
    assert.ok(contrast("#ffffff", p.accent) >= 4.5, `${id} white on accent`);
    if (p.sidebar && p.sidebar.startsWith("#")) {
      assert.ok(contrast(p.sidebarInk, p.sidebar) >= 4.5, `${id} sidebar ink`);
      assert.ok(contrast(p.sidebarMuted, p.sidebar) >= 4.5, `${id} sidebar muted`);
    }
  }
});

check("Soft Violet accent variants: 4 options, base unchanged, AA white text", () => {
  const variants = templateById("soft-violet").accentVariants;
  assert.deepEqual(variants.map((v) => v.id), ["mint", "coral", "gold", "blue"]);
  for (const v of variants) {
    const p = resolvePalette({ template: "soft-violet", animation: "soft", accentVariant: v.id });
    assert.equal(p.accent, v.accent);
    assert.equal(p.accentSoft, v.accentSoft);
    assert.equal(p.primary, "#7c3aed", "base primary untouched");
    assert.equal(p.background, "#fbf9ff", "base background untouched");
    assert.ok(contrast("#ffffff", v.accent) >= 4.5, `${v.id} white on accent`);
  }
  // No variant chosen = default mint accent from the demo.
  assert.equal(resolvePalette({ template: "soft-violet", animation: "soft" }).accent, "#047857");
});

check("select/preview/save/reload: both surfaces keep theme + accent variant", () => {
  const saved = {
    appearance: {
      home: { template: "soft-violet", animation: "soft", accentVariant: "coral" },
      staff: { template: "bluebird", animation: "full" },
      customThemes: [],
    },
  };
  const loaded = normalizeAppearance(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(loaded.home, saved.appearance.home);
  assert.deepEqual(loaded.staff, saved.appearance.staff);
  const cache = buildCache(loaded);
  assert.equal(cache.vars["--home-accent"], "#d92d20");
  assert.equal(cache.vars["--home-sidebar"], "#f1ebff");
  assert.equal(cache.vars["--staff-primary"], "#2d493b");
  assert.equal(cache.vars["--staff-sidebar"], "#f3eadb");
  assert.equal(cache.homeDark, false);
  assert.equal(cache.staffDark, false);
});

check("bad accent variant is dropped, theme itself survives", () => {
  const loaded = normalizeAppearance({
    appearance: {
      home: { template: "soft-violet", animation: "soft", accentVariant: "neon" },
      staff: { template: "velvet-room", animation: "soft", accentVariant: "mint" },
      customThemes: [],
    },
  });
  assert.equal(loaded.home.template, "soft-violet");
  assert.equal(loaded.home.accentVariant, undefined);
  assert.equal(loaded.staff.template, "velvet-room");
  assert.equal(loaded.staff.accentVariant, undefined, "variant only for templates offering it");
});

check("per-login staff preference keeps accent variant through sanitize", () => {
  assert.deepEqual(
    sanitizePreference("appearanceStaff", {
      template: "soft-violet", animation: "soft", accentVariant: "gold",
    }),
    { template: "soft-violet", animation: "soft", accentVariant: "gold" },
  );
  assert.deepEqual(
    sanitizePreference("appearanceStaff", {
      template: "soft-violet", animation: "soft", accentVariant: "bad variant!",
    }),
    { template: "soft-violet", animation: "soft" },
  );
});

check("My Themes still resolves; deleted library theme falls back safely", () => {
  const mine = {
    id: "mine-1", name: "Mine", primary: "#123456", accent: "#654321",
    background: "#f7faff", animationStyle: "aurora",
  };
  const loaded = normalizeAppearance({
    appearance: {
      home: { template: "custom:mine-1", animation: "soft" },
      staff: { template: "custom:gone", animation: "soft" },
      customThemes: [mine],
    },
  });
  assert.equal(loaded.customThemes.length, 1);
  assert.equal(resolvePalette(loaded.home, loaded.customThemes).primary, "#123456");
  assert.equal(loaded.staff.template, "royal-violet", "staff default fallback");
});

check("existing templates emit classic sidebar gradient (unchanged look)", () => {
  const cache = buildCache(DEFAULT_APPEARANCE);
  assert.ok(cache.vars["--staff-sidebar"].includes("linear-gradient"));
  assert.ok(cache.vars["--staff-sidebar"].includes("#2a1458"));
  assert.equal(cache.vars["--staff-primary"], "#6d28d9");
  assert.equal(cache.vars["--home-primary"], "#0b4fd6");
});

check("Planner Cream: cream light palette + Good-night dark palette, AA both", () => {
  const t = templateById("planner-cream");
  assert.equal(t.palette.background, "#fff8ec");
  assert.equal(t.palette.primary, "#5f7161");
  assert.equal(t.palette.accent, "#c05621");
  assert.equal(t.palette.motif, "planner-hills");
  const night = resolvePalette({ template: "planner-cream", animation: "soft" }, [], true);
  assert.equal(night.background, "#23201a");
  assert.equal(night.ink, "#f5ebd9");
  for (const p of [t.palette, night]) {
    assert.ok(contrast(p.ink, p.background) >= 4.5);
    assert.ok(contrast(p.muted, p.card) >= 4.5);
    assert.ok(contrast("#ffffff", p.primary) >= 4.5);
    assert.ok(contrast("#ffffff", p.accent) >= 4.5);
    assert.ok(contrast(p.sidebarMuted, p.sidebar) >= 4.5);
  }
  // Dark flag does not change templates without a night palette.
  assert.equal(
    resolvePalette({ template: "soft-violet", animation: "soft" }, [], true).background,
    "#fbf9ff",
  );
  const cache = buildCache(
    { home: { template: "planner-cream", animation: "soft" },
      staff: { template: "planner-cream", animation: "soft" }, customThemes: [] },
    true,
  );
  assert.equal(cache.vars["--staff-background"], "#23201a", "staff night");
  assert.equal(cache.vars["--home-background"], "#fff8ec", "home stays light");
});

check("Glass Blue: reel palette, glass motif, both surfaces select + cache", () => {
  const t = templateById("glass-blue");
  assert.equal(t.name, "Glass Blue");
  assert.equal(t.palette.primary, "#2563eb");
  assert.equal(t.palette.accent, "#0369a1");
  assert.equal(t.palette.background, "#e8f2fe");
  assert.equal(t.palette.motif, "glass-blobs");
  assert.equal(t.animationStyle, "aurora");
  assert.ok(t.palette.sidebar.includes("rgba(255,255,255"), "translucent glass sidebar");
  // Sidebar text reads on the lightest blob-tinted backdrop too.
  assert.ok(contrast(t.palette.sidebarInk, "#dbeafe") >= 4.5);
  assert.ok(contrast(t.palette.sidebarMuted, "#eaf3ff") >= 4.5);
  const loaded = normalizeAppearance({ appearance: {
    home: { template: "glass-blue", animation: "full" },
    staff: { template: "glass-blue", animation: "soft" },
    customThemes: [],
  }});
  assert.equal(loaded.home.template, "glass-blue");
  assert.equal(loaded.staff.template, "glass-blue");
  const cache = buildCache(loaded);
  assert.equal(cache.staffTemplate, "glass-blue");
  assert.equal(cache.homeTemplate, "glass-blue");
  assert.equal(cache.vars["--staff-primary"], "#2563eb");
  assert.equal(cache.staffDark, false);
  assert.deepEqual(
    sanitizePreference("appearanceStaff", { template: "glass-blue", animation: "soft" }),
    { template: "glass-blue", animation: "soft" },
  );
});

console.log(`\n${passed}/11 appearance theme checks passed`);
