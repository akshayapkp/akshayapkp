/* Dummy-data tests for per-login personalization (Area 10, 2026-12-30).
   Run: node scripts/test-user-preferences.mjs
   A mock store stands in for akshaya_shared_records rows; identity is
   the (dummy) session username, exactly as the API derives it. */
import assert from "node:assert";
import {
  COMMON_RECORD_ID,
  applyDashboardCards,
  applyOrderedIds,
  canWriteScope,
  preferenceSource,
  prefsFromPayload,
  recordIdForUsername,
  resolvePreference,
  sanitizePreference,
  starredFirst,
  toggleStarred,
} from "../lib/user-preferences.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

/* Mock shared-records store: record_id -> payload { prefs, previous } */
const rows = new Map();
function readBag(recordId) {
  return prefsFromPayload(rows.get(recordId) ?? null);
}
function writePref(session, key, value, scope = "own") {
  // Mirrors app/api/user-preferences PUT: scope gate + sanitize + merge.
  if (!canWriteScope(session.role, key, scope)) return { ok: false, status: 403 };
  const clean = value === null ? null : sanitizePreference(key, value);
  if (value !== null && clean === null) return { ok: false, status: 400 };
  const recordId = scope === "common" ? COMMON_RECORD_ID : recordIdForUsername(session.username);
  const previous = readBag(recordId);
  const next = { ...previous };
  if (clean === null) delete next[key]; else next[key] = clean;
  rows.set(recordId, { prefs: next, previous });
  return { ok: true };
}
function effective(session, key) {
  return resolvePreference(key, readBag(recordIdForUsername(session.username)), readBag(COMMON_RECORD_ID));
}
function source(session, key) {
  return preferenceSource(key, readBag(recordIdForUsername(session.username)), readBag(COMMON_RECORD_ID));
}

const staffA = { username: "StaffA", role: "staff" };
const staffB = { username: "staffb", role: "staff" };
const admin = { username: "admin", role: "admin" };

check("staff A tools layout does not affect staff B or admin", () => {
  const layout = { order: [{ id: 1, name: "Resume", url: "/resume-builder", bgColor: "x", isInternal: true }] };
  assert.equal(writePref(staffA, "toolsLayout", layout).ok, true);
  assert.deepEqual(effective(staffA, "toolsLayout"), layout);
  assert.equal(effective(staffB, "toolsLayout"), undefined);
  assert.equal(effective(admin, "toolsLayout"), undefined);
});

check("staff cannot write common scope (server refuses)", () => {
  assert.equal(writePref(staffA, "toolsLayout", { order: [] }, "common").ok, false);
  assert.equal(writePref(staffB, "dashboardCards", { order: [], hidden: [] }, "common").status, 403);
  // Personal-only keys have no common row even for admin.
  assert.equal(writePref(admin, "resumeTemplateStars", { starred: [] }, "common").ok, false);
});

check("admin common reaches staff without personal override; override wins for that staff only", () => {
  const commonCards = { order: ["/b", "/a"], hidden: [] };
  assert.equal(writePref(admin, "dashboardCards", commonCards, "common").ok, true);
  assert.deepEqual(effective(staffB, "dashboardCards"), commonCards);
  assert.equal(source(staffB, "dashboardCards"), "common");

  const ownCards = { order: ["/a"], hidden: ["/b"] };
  assert.equal(writePref(staffA, "dashboardCards", ownCards).ok, true);
  assert.deepEqual(effective(staffA, "dashboardCards"), ownCards);
  assert.equal(source(staffA, "dashboardCards"), "own");
  // B still on common, admin (no own override yet) also on common.
  assert.deepEqual(effective(staffB, "dashboardCards"), commonCards);
  assert.deepEqual(effective(admin, "dashboardCards"), commonCards);
});

check("admin own-only change does not reach staff", () => {
  const adminOwn = { order: ["/a", "/b"], hidden: [] };
  assert.equal(writePref(admin, "dashboardCards", adminOwn, "own").ok, true);
  assert.deepEqual(effective(admin, "dashboardCards"), adminOwn);
  assert.deepEqual(effective(staffB, "dashboardCards"), { order: ["/b", "/a"], hidden: [] });
});

check("clearing own override falls back to common", () => {
  assert.equal(writePref(staffA, "dashboardCards", null).ok, true);
  assert.equal(source(staffA, "dashboardCards"), "common");
});

check("resume stars are per login and starred come first in star order", () => {
  writePref(staffA, "resumeTemplateStars", { starred: ["template-7", "template-2"] });
  writePref(staffB, "resumeTemplateStars", { starred: ["template-3"] });
  const templates = ["template-1", "template-2", "template-3", "template-7"].map((id) => ({ id }));
  assert.deepEqual(
    starredFirst(templates, effective(staffA, "resumeTemplateStars").starred).map((t) => t.id),
    ["template-7", "template-2", "template-1", "template-3"]
  );
  assert.deepEqual(
    starredFirst(templates, effective(staffB, "resumeTemplateStars").starred).map((t) => t.id),
    ["template-3", "template-1", "template-2", "template-7"]
  );
  assert.equal(effective(admin, "resumeTemplateStars"), undefined);
  assert.deepEqual(toggleStarred(["a", "b"], "a"), ["b"]);
  assert.deepEqual(toggleStarred(["a"], "c"), ["a", "c"]);
});

check("preferences persist keyed by session identity (case-insensitive username)", () => {
  writePref({ username: "STAFFA", role: "staff" }, "themeMode", { mode: "dark", animation: "off" });
  assert.deepEqual(effective(staffA, "themeMode"), { mode: "dark", animation: "off" });
  assert.equal(effective(staffB, "themeMode"), undefined);
  assert.equal(recordIdForUsername(" StaffA "), "staffa");
});

check("personal keys never read the common row", () => {
  // Even if a common row somehow held a personal key, it is ignored.
  rows.set(COMMON_RECORD_ID, {
    prefs: { ...readBag(COMMON_RECORD_ID), themeMode: { mode: "dark", animation: "on" } },
  });
  assert.equal(effective(staffB, "themeMode"), undefined);
});

check("dashboard cards apply: order, hidden, new actions appended", () => {
  const actions = [{ href: "/a" }, { href: "/b" }, { href: "/c" }];
  assert.deepEqual(applyDashboardCards(actions, undefined), actions);
  assert.deepEqual(
    applyDashboardCards(actions, { order: ["/c", "/a"], hidden: ["/b"] }).map((a) => a.href),
    ["/c", "/a"]
  );
  assert.deepEqual(
    applyDashboardCards(actions, { order: ["/c", "/gone"], hidden: [] }).map((a) => a.href),
    ["/c", "/a", "/b"]
  );
});

check("sanitizers cap and clean values; bad shapes rejected", () => {
  assert.deepEqual(
    sanitizePreference("resumeTemplateStars", { starred: ["a", "a", " b ", 5, ""] }),
    { starred: ["a", "b", "5"] }
  );
  assert.equal(sanitizePreference("toolsLayout", { order: "nope" }), null);
  assert.deepEqual(sanitizePreference("themeMode", { mode: "blue", animation: "x" }), {
    mode: "light",
    animation: "on",
  });
  assert.equal(sanitizePreference("appearanceStaff", { template: "" }), null);
  assert.deepEqual(
    sanitizePreference("appearanceStaff", {
      template: "royal-violet",
      animation: "soft",
      custom: { primary: "red", accent: "#fff", background: "#000" },
    }),
    { template: "royal-violet", animation: "soft" }
  );
  const many = sanitizePreference("portalFavourites", {
    ids: Array.from({ length: 500 }, (_, i) => `p${i}`),
  });
  assert.equal(many.ids.length, 200);
});

check("stored payload round-trips through prefsFromPayload, unknown keys dropped", () => {
  const bag = prefsFromPayload({
    prefs: { sidebar: { pinned: false }, hackerKey: { x: 1 }, themeMode: { mode: "dark", animation: "on" } },
    previous: {},
  });
  assert.deepEqual(bag, { sidebar: { pinned: false }, themeMode: { mode: "dark", animation: "on" } });
});

check("Area 4 favourite tools: ordered list persists per login, admin common vs own", () => {
  // Admin common default favourite tools.
  assert.equal(
    writePref(admin, "dashboardFavouriteTools", { tools: ["/resume-builder", "/pdf-editor"] }, "common").ok,
    true
  );
  assert.deepEqual(effective(staffB, "dashboardFavouriteTools"), {
    tools: ["/resume-builder", "/pdf-editor"],
  });
  // Staff A drag-rearranges + adds a favourite: own panel only.
  writePref(staffA, "dashboardFavouriteTools", {
    tools: ["/photo-studio", "/resume-builder", "/pdf-editor"],
  });
  assert.deepEqual(effective(staffA, "dashboardFavouriteTools").tools, [
    "/photo-studio", "/resume-builder", "/pdf-editor",
  ]);
  assert.deepEqual(effective(staffB, "dashboardFavouriteTools").tools, [
    "/resume-builder", "/pdf-editor",
  ]);
  // Staff cannot push favourites to everyone.
  assert.equal(
    writePref(staffA, "dashboardFavouriteTools", { tools: [] }, "common").ok,
    false
  );
  // Admin own-only favourites do not reach staff.
  writePref(admin, "dashboardFavouriteTools", { tools: ["/translator"] }, "own");
  assert.deepEqual(effective(admin, "dashboardFavouriteTools").tools, ["/translator"]);
  assert.deepEqual(effective(staffB, "dashboardFavouriteTools").tools, [
    "/resume-builder", "/pdf-editor",
  ]);
  // onlySaved resolution: favourites are the whole selection, in order.
  const catalogue = ["/pdf-editor", "/resume-builder", "/photo-studio", "/translator"]
    .map((href) => ({ href }));
  assert.deepEqual(
    applyOrderedIds(catalogue, (t) => t.href, effective(staffA, "dashboardFavouriteTools").tools, { onlySaved: true })
      .map((t) => t.href),
    ["/photo-studio", "/resume-builder", "/pdf-editor"]
  );
});

check("Area 4 section order: scoped, hidden respected, new sections append", () => {
  writePref(admin, "dashboardSectionOrder", { order: ["stats", "quick-boxes"], hidden: [] }, "common");
  assert.equal(source(staffB, "dashboardSectionOrder"), "common");
  writePref(staffB, "dashboardSectionOrder", {
    order: ["quick-boxes", "stats", "wallets"],
    hidden: ["wallets"],
  });
  const sections = ["quick-boxes", "stats", "analysis", "wallets"].map((id) => ({ id }));
  const pref = effective(staffB, "dashboardSectionOrder");
  assert.deepEqual(
    applyOrderedIds(sections, (s) => s.id, pref.order, { hidden: pref.hidden }).map((s) => s.id),
    ["quick-boxes", "stats", "analysis"]
  );
  // A (no override) still follows admin common.
  assert.equal(source(staffA, "dashboardSectionOrder"), "common");
});

check("Service Entry theme: staff own only, admin common default, own wins", () => {
  assert.equal(writePref(staffA, "serviceEntryTheme", { theme: "green" }).ok, true);
  assert.deepEqual(effective(staffA, "serviceEntryTheme"), { theme: "green" });
  assert.equal(writePref(staffA, "serviceEntryTheme", { theme: "rose" }, "common").ok, false);
  assert.equal(writePref(admin, "serviceEntryTheme", { theme: "blue" }, "common").ok, true);
  assert.deepEqual(effective(staffB, "serviceEntryTheme"), { theme: "blue" });
  assert.deepEqual(effective(staffA, "serviceEntryTheme"), { theme: "green" });
  assert.equal(writePref(admin, "serviceEntryTheme", { theme: "amber" }).ok, true);
  assert.deepEqual(effective(admin, "serviceEntryTheme"), { theme: "amber" });
  assert.deepEqual(effective(staffB, "serviceEntryTheme"), { theme: "blue" });
  assert.equal(writePref(staffB, "serviceEntryTheme", { theme: "neon" }).ok, false);
});

console.log(`\n${passed} checks passed`);
