/* Dummy-data tests for Quick Hub + announcements + bell (2026-12-30).
   Run: node scripts/test-quick-hub.mjs
   No production data, no network, no real notices. */
import assert from "node:assert";
import { existsSync } from "node:fs";
import {
  DEFAULT_DASHBOARD_CARDS, MAX_DASHBOARD_CARDS, announcementVisibleTo,
  dashboardCardTargets, dashboardCardsForUser, dashboardCardsOrDefault,
  hubPayload, reorderVisibleDashboardCards, withPersonalDashboardCards,
  moveDashboardCard, normalizeDashboardCardHref, normalizeQuickLinkUrl,
  parseHubPayload, reorderDashboardCard, siteShortcuts,
  upsertAnnouncement, upsertDashboardCard, upsertQuickLink,
  visibleAnnouncements, visibleDashboardCards,
} from "../lib/quick-hub.ts";
import {
  activeBellNotices, bellBadgeCount, bellNoticesFromResponse, toBellNotices,
} from "../lib/notices-bell.ts";
import {
  deniedFeatureForPath, hasFeatureAccess, mergePermissions, permissionForPath,
} from "../lib/feature-permissions.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const TODAY = "2026-12-30";

const dummyAnn = (over = {}) => ({
  id: 1, title: "Dummy meeting", subtitle: "9:30 AM", content: "Dummy details",
  date: "30/12/2026", unread: true, targetAll: true, selectedStaff: ["All Staff"],
  ...over,
});

// Manual announcement -> appears in the bell list for staff.
check("added announcement shows in bell list", () => {
  const list = upsertAnnouncement([], dummyAnn());
  const bell = visibleAnnouncements(list, ["staffone", "Staff One"], [], TODAY);
  assert.equal(bell.length, 1);
  assert.equal(bellBadgeCount(0, bell.length), 1);
});

// Targeted announcement: stored staff NAME must match a login whose
// username differs (the old bell compared name vs username only).
check("targeted announcement matches by name or username", () => {
  const ann = dummyAnn({ targetAll: false, selectedStaff: ["Staff One"] });
  assert.equal(announcementVisibleTo(ann, ["staffone", "Staff One"], [], TODAY), true);
  assert.equal(announcementVisibleTo(ann, ["staffone"], [], TODAY), false);
  assert.equal(announcementVisibleTo(ann, ["othertwo", "Staff Two"], [], TODAY), false);
  const byUsername = dummyAnn({ targetAll: false, selectedStaff: ["staffone"] });
  assert.equal(announcementVisibleTo(byUsername, ["StaffOne", "Staff One"], [], TODAY), true);
});

// Edit / hide / expiry / dismissed.
check("edit replaces, hidden+expired+dismissed stay out of bell", () => {
  let list = upsertAnnouncement([], dummyAnn());
  list = upsertAnnouncement(list, dummyAnn({ title: "Dummy meeting moved" }));
  assert.equal(list.length, 1);
  assert.equal(list[0].title, "Dummy meeting moved");
  assert.equal(visibleAnnouncements([dummyAnn({ active: false })], ["x"], [], TODAY).length, 0);
  assert.equal(visibleAnnouncements([dummyAnn({ expiresOn: "2026-12-29" })], ["x"], [], TODAY).length, 0);
  assert.equal(visibleAnnouncements([dummyAnn({ expiresOn: "2026-12-30" })], ["x"], [], TODAY).length, 1);
  assert.equal(visibleAnnouncements([dummyAnn()], ["x"], [1], TODAY).length, 0);
  // Old records without active/expiresOn still show.
  assert.equal(visibleAnnouncements([dummyAnn()], ["x"], [], TODAY).length, 1);
});

// Sync payload round-trip; foreign payloads rejected.
check("hub sync payload round-trips, foreign rows ignored", () => {
  const data = {
    announcements: [dummyAnn()],
    quickLinks: [{ id: 2, name: "Dummy", url: "https://example.com", bgColor: "bg-blue-600", iconName: "Globe" }],
  };
  assert.deepEqual(parseHubPayload(hubPayload(data)), data);
  assert.equal(parseHubPayload({ storageKey: "__smart_akshaya_shared_storage__", data }), null);
  assert.equal(parseHubPayload(null), null);
  // Malformed entries dropped, not crashed on.
  const messy = parseHubPayload(hubPayload({
    announcements: [dummyAnn(), { id: "x" }, null],
    quickLinks: [{ id: 3, name: "Bad", url: "javascript:alert(1)" }],
  }));
  assert.equal(messy.announcements.length, 1);
  assert.equal(messy.quickLinks.length, 0);
});

// Quick link URL normalising.
check("quick link urls normalised, unsafe schemes rejected", () => {
  assert.equal(normalizeQuickLinkUrl("example.com"), "https://example.com");
  assert.equal(normalizeQuickLinkUrl("https://example.com/x"), "https://example.com/x");
  assert.equal(normalizeQuickLinkUrl("/dashboard/settings"), "/dashboard/settings");
  assert.equal(normalizeQuickLinkUrl("javascript:alert(1)"), null);
  assert.equal(normalizeQuickLinkUrl("data:text/html,hi"), null);
  assert.equal(normalizeQuickLinkUrl(""), null);
  const links = upsertQuickLink([], { id: 5, name: "A", url: "https://a.example", bgColor: "bg-blue-600", iconName: "Globe" });
  assert.equal(upsertQuickLink(links, { ...links[0], name: "B" })[0].name, "B");
});

// Mock Instinct auto-notice -> staff bell (no token, no network).
check("mock Instinct notice reaches bell, expired filtered", () => {
  const mockResponse = {
    ok: true,
    notices: [
      { title: "Dummy scholarship last date", tag: "സ്കോളർഷിപ്പ്", lastDate: "2027-01-05", link: "https://example.gov.in", documents: ["Aadhaar"] },
      { title: "Dummy expired notice", lastDate: "2026-12-01" },
      { title: "Dummy bad link", link: "javascript:alert(1)" },
    ],
  };
  const bell = activeBellNotices(bellNoticesFromResponse(true, mockResponse), TODAY);
  assert.deepEqual(bell.map((n) => n.title), ["Dummy scholarship last date", "Dummy bad link"]);
  assert.equal(bell[0].link, "https://example.gov.in");
  assert.equal(bell[0].documents, undefined); // documents never enter bell
  assert.equal(bell[1].link, undefined);
  assert.deepEqual(bellNoticesFromResponse(false, mockResponse), []); // 401 -> announcements only
  assert.deepEqual(toBellNotices("nope"), []);
});

// Every site shortcut destination exists as a real route.
check("all site shortcuts resolve to real pages", () => {
  const shortcuts = siteShortcuts();
  assert.ok(shortcuts.length >= 20, `shortcuts=${shortcuts.length}`);
  for (const s of shortcuts) {
    const page = new URL(`../app${s.path}/page.tsx`, import.meta.url);
    assert.ok(existsSync(page), `${s.label} -> ${s.path} has no page`);
  }
  const paths = shortcuts.map((s) => s.path);
  assert.ok(paths.includes("/dashboard/settings/attendance-qr"), "QR settings shortcut");
  assert.ok(paths.includes("/dashboard/settings/print-station"), "Print settings shortcut");
  assert.ok(paths.includes("/dashboard/tools-hub"), "Tools hub shortcut");
  assert.equal(new Set(paths).size, paths.length, "no duplicate shortcuts");
});

// Permission OFF hides/blocks Quick Hub; public surfaces untouched.
check("Quick Hub permission OFF blocks, public pages stay open", () => {
  const off = mergePermissions([]).map((i) =>
    i.featureName === "Quick Hub" ? { ...i, staffAccess: false } : i);
  assert.equal(hasFeatureAccess(off, "Quick Hub", "staff"), false);
  assert.equal(deniedFeatureForPath(off, "/dashboard/quick-hub", "staff"), "Quick Hub");
  assert.equal(hasFeatureAccess(off, "Quick Hub", "admin"), true);
  assert.equal(permissionForPath("/smart-contacts"), null);
  assert.equal(permissionForPath("/"), null);
});

// ---- Dashboard cards (Quick Hub customizable top strip) ----

check("old payload without dashboardCards keeps default strip", () => {
  const old = parseHubPayload(hubPayload({ announcements: [], quickLinks: [] }));
  assert.equal(old.dashboardCards, undefined);
  assert.deepEqual(
    dashboardCardsOrDefault(old).map((c) => c.label),
    ["New Service Entry", "Billed Services", "Tools", "Print Station", "Portal Websites"],
  );
  // Admin removing every card is deliberate: empty stays empty.
  const emptied = parseHubPayload(hubPayload({
    announcements: [], quickLinks: [], dashboardCards: [],
  }));
  assert.deepEqual(emptied.dashboardCards, []);
  assert.deepEqual(dashboardCardsOrDefault(emptied), []);
});

check("dashboard cards sync round-trip, unsafe hrefs dropped", () => {
  const cards = [
    { id: "c1", label: "Dummy Seasonal", sub: "Apply now", href: "https://example.gov.in/apply", icon: "globe" },
    { id: "c2", label: "Bad", sub: "", href: "javascript:alert(1)", icon: "globe" },
    { id: "c3", label: "Plain http", sub: "", href: "http://example.com", icon: "globe" },
    { id: "c1", label: "Duplicate id", sub: "", href: "/dashboard", icon: "home" },
  ];
  const parsed = parseHubPayload(hubPayload({
    announcements: [], quickLinks: [], dashboardCards: cards,
  }));
  assert.deepEqual(parsed.dashboardCards.map((c) => c.id), ["c1"]);
  assert.equal(parsed.dashboardCards[0].permissionName, undefined);
  assert.equal(normalizeDashboardCardHref("example.gov.in"), "https://example.gov.in");
  assert.equal(normalizeDashboardCardHref("/portal-websites"), "/portal-websites");
  assert.equal(normalizeDashboardCardHref("//evil.example"), null);
});

check("internal card permission derives from path when not stored", () => {
  const parsed = parseHubPayload(hubPayload({
    announcements: [], quickLinks: [],
    dashboardCards: [{ id: "x", label: "Bills", sub: "", href: "/dashboard/billed-services", icon: "receipt" }],
  }));
  assert.equal(parsed.dashboardCards[0].permissionName, "Billed Services");
});

check("card order: move up/down, drag reorder, cap", () => {
  const list = DEFAULT_DASHBOARD_CARDS;
  const moved = moveDashboardCard(list, list[0].id, 1);
  assert.equal(moved[1].id, list[0].id);
  assert.equal(moveDashboardCard(list, list[0].id, -1), list);
  const dragged = reorderDashboardCard(list, list[4].id, list[0].id);
  assert.equal(dragged[0].id, list[4].id);
  assert.equal(dragged.length, list.length);
  let full = [];
  for (let i = 0; i < MAX_DASHBOARD_CARDS + 3; i++) {
    full = upsertDashboardCard(full, {
      id: `card-${i}`, label: `Card ${i}`, sub: "", href: "/dashboard", icon: "home",
    });
  }
  assert.equal(full.length, MAX_DASHBOARD_CARDS);
  // Editing an existing card still works at the cap.
  assert.equal(upsertDashboardCard(full, { ...full[0], label: "Renamed" })[0].label, "Renamed");
});

check("permissions hide internal cards, external + public stay", () => {
  const cards = [
    ...DEFAULT_DASHBOARD_CARDS,
    { id: "ext", label: "Dummy Seasonal", sub: "", href: "https://example.gov.in", icon: "globe" },
    { id: "scan", label: "Smart Scan", sub: "", href: "/smart-scan", icon: "scan-text" },
  ];
  // Default staff: Billed Services + Print Station are OFF by default.
  const staff = visibleDashboardCards(cards, mergePermissions([]), "staff");
  assert.deepEqual(staff.map((c) => c.label),
    ["New Service Entry", "Tools", "Portal Websites", "Dummy Seasonal", "Smart Scan"]);
  // Admin sees everything.
  assert.equal(visibleDashboardCards(cards, mergePermissions([]), "admin").length, cards.length);
  // Tools master OFF also hides tool cards (Portal Websites).
  const toolsOff = mergePermissions([]).map((i) =>
    i.featureName === "Tools" ? { ...i, staffAccess: false } : i);
  const labels = visibleDashboardCards(cards, toolsOff, "staff").map((c) => c.label);
  assert.ok(!labels.includes("Tools") && !labels.includes("Portal Websites"));
  assert.ok(labels.includes("Dummy Seasonal"));
  // Granting Billed Services brings that card back.
  const granted = mergePermissions([]).map((i) =>
    i.featureName === "Billed Services" ? { ...i, staffAccess: true } : i);
  assert.ok(visibleDashboardCards(cards, granted, "staff")
    .some((c) => c.label === "Billed Services"));
});

check("every internal card target resolves to a real page", () => {
  const targets = dashboardCardTargets();
  assert.ok(targets.length >= 40, `targets=${targets.length}`);
  for (const t of targets) {
    const page = t.href === "/"
      ? new URL("../app/page.tsx", import.meta.url)
      : new URL(`../app${t.href}/page.tsx`, import.meta.url);
    assert.ok(existsSync(page), `${t.label} -> ${t.href} has no page`);
  }
  const hrefs = targets.map((t) => t.href);
  assert.equal(new Set(hrefs).size, hrefs.length, "no duplicate targets");
  for (const href of ["/dashboard/service-entry", "/portal-websites", "/print-station-admin", "/smart-scan", "/dashboard/quick-hub"]) {
    assert.ok(hrefs.includes(href), `missing target ${href}`);
  }
});

check("personal cards affect only that login, common untouched", () => {
  const common = [{ id: "c", label: "Common", sub: "", href: "/dashboard", icon: "home" }];
  const mine = [{ id: "m", label: "Mine", sub: "", href: "https://example.gov.in", icon: "globe" }];
  let data = { announcements: [], quickLinks: [], dashboardCards: common };
  data = withPersonalDashboardCards(data, " Staff One ", mine);
  assert.equal(dashboardCardsForUser(data, "staff one").source, "personal");
  assert.deepEqual(dashboardCardsForUser(data, "staff one").cards.map((c) => c.label), ["Mine"]);
  assert.deepEqual(dashboardCardsForUser(data, "other").cards.map((c) => c.label), ["Common"]);
  assert.equal(dashboardCardsForUser(data, "other").source, "common");
  assert.deepEqual(data.dashboardCards, common);
  // Sync round-trip keeps personal map; clearing returns to common.
  const parsed = parseHubPayload(hubPayload(data));
  assert.deepEqual(parsed.personalDashboardCards["staff one"].map((c) => c.label), ["Mine"]);
  const cleared = withPersonalDashboardCards(parsed, "staff one", undefined);
  assert.equal(cleared.personalDashboardCards, undefined);
  assert.equal(dashboardCardsForUser(cleared, "staff one").source, "common");
  // No common + no personal = original five.
  assert.equal(dashboardCardsForUser({ announcements: [], quickLinks: [] }, "x").source, "default");
  // Empty personal list is deliberate (own panel shows no cards).
  const emptied = withPersonalDashboardCards(data, "staff one", []);
  assert.deepEqual(dashboardCardsForUser(emptied, "staff one").cards, []);
});

check("drag reorder of visible boxes keeps hidden boxes in their slots", () => {
  const full = ["a", "hidden", "b", "c"].map((id) => ({
    id, label: id, sub: "", href: "/dashboard", icon: "home",
  }));
  const next = reorderVisibleDashboardCards(full, ["c", "a", "b"]);
  assert.deepEqual(next.map((x) => x.id), ["c", "hidden", "a", "b"]);
});

console.log(`\n${passed}/${passed} quick-hub checks passed`);
