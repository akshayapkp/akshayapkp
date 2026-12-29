/* Dummy-data tests for Quick Hub + announcements + bell (2026-12-30).
   Run: node scripts/test-quick-hub.mjs
   No production data, no network, no real notices. */
import assert from "node:assert";
import { existsSync } from "node:fs";
import {
  announcementVisibleTo, hubPayload, normalizeQuickLinkUrl, parseHubPayload,
  siteShortcuts, upsertAnnouncement, upsertQuickLink, visibleAnnouncements,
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

console.log(`\n${passed}/${passed} quick-hub checks passed`);
