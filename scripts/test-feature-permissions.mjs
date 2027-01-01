/* Dummy-data logic tests for Feature Permissions (2026-12-29).
   Run: node scripts/test-feature-permissions.mjs */
import assert from "node:assert";
import {
  CREDIT_ALL_STAFF_FEATURE,
  PERMISSION_CATALOG,
  canViewAllStaffCredits,
  defaultPermissions,
  hasFeatureAccess,
  mergePermissions,
  permissionForPath,
} from "../lib/feature-permissions.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

// (a) Old saved settings (25 rows, ids 1-25) load unchanged.
const oldSaved = defaultPermissions()
  .filter((i) => Number(i.id) <= 25)
  .map((i) => i.featureName === "Expenses" ? { ...i, staffAccess: true }
    : i.featureName === "Dashboard" ? { ...i, onlineStaffAccess: true } : i);
check("old saved values preserved", () => {
  const merged = mergePermissions(oldSaved);
  for (const row of oldSaved) {
    const got = merged.find((i) => i.featureName === row.featureName);
    assert.deepEqual(
      [got.accountantAccess, got.staffAccess, got.onlineStaffAccess],
      [row.accountantAccess, row.staffAccess, row.onlineStaffAccess], row.featureName);
  }
});

// (b) New keys default to current effective visibility per role.
check("new keys default to previous visibility", () => {
  const merged = mergePermissions(oldSaved);
  const get = (n) => merged.find((i) => i.featureName === n);
  assert.deepEqual([get("Tools").accountantAccess, get("Tools").staffAccess, get("Tools").onlineStaffAccess], [true, true, true]);
  assert.deepEqual([get("Smart Contacts").accountantAccess, get("Smart Contacts").staffAccess, get("Smart Contacts").onlineStaffAccess], [true, true, true]);
  assert.deepEqual([get("Print Station").accountantAccess, get("Print Station").staffAccess, get("Print Station").onlineStaffAccess], [false, false, false]);
  const credit = get(CREDIT_ALL_STAFF_FEATURE);
  assert.deepEqual([credit.accountantAccess, credit.staffAccess, credit.onlineStaffAccess], [false, false, false]);
  assert.equal(merged.length, PERMISSION_CATALOG.length);
});

// Every sidebar item is in the catalog.
check("all sidebar items listed", () => {
  const names = new Set(PERMISSION_CATALOG.map((i) => i.featureName));
  for (const n of ["Dashboard","Tools","Application Forms","Service Entry","Billed Services",
    "Saved Bills","Work Status","App Services","Wallet Management","Transaction History",
    "Expenses","Credit Details","Service Management","Staff Performance","Customer Details",
    "Smart Contacts","Quick Hub","TV Advertisement Management","Print Station","Settings"])
    assert.ok(names.has(n), n);
});

// (c) Credit visibility.
check("credit: admin all, granted accounting all, ungranted own only", () => {
  const base = mergePermissions(oldSaved);
  assert.equal(canViewAllStaffCredits(base, "admin"), true);
  assert.equal(canViewAllStaffCredits(base, "accountant"), false);
  assert.equal(canViewAllStaffCredits(base, "staff"), false);
  const granted = base.map((i) => i.featureName === CREDIT_ALL_STAFF_FEATURE
    ? { ...i, accountantAccess: true } : i);
  assert.equal(canViewAllStaffCredits(granted, "accountant"), true);
  assert.equal(canViewAllStaffCredits(granted, "staff"), false);
  assert.equal(canViewAllStaffCredits(granted, "online_staff"), false);
  // Legacy Credit Details accountant toggle still honoured.
  assert.equal(canViewAllStaffCredits(base, "accountant", true), true);
  assert.equal(canViewAllStaffCredits(base, "staff", true), false);
});

// Dummy credit filtering mirroring popup/Details rule.
check("dummy credits filtered by grant", () => {
  const bills = [
    { customerName: "Dummy A", staffName: "Staff One", owedAmount: 100 },
    { customerName: "Dummy B", staffName: "Staff Two", owedAmount: 200 },
    { customerName: "Dummy C", staffName: "Accountant One", owedAmount: 300 },
  ];
  const visible = (perms, role, me) => canViewAllStaffCredits(perms, role)
    ? bills : bills.filter((b) => b.staffName === me);
  const granted = mergePermissions(oldSaved).map((i) =>
    i.featureName === CREDIT_ALL_STAFF_FEATURE ? { ...i, accountantAccess: true } : i);
  assert.equal(visible(granted, "accountant", "Accountant One").length, 3);
  assert.equal(visible(granted, "staff", "Staff One").length, 1);
  assert.equal(visible(granted, "admin", "Admin").length, 3);
});

// (d) Sidebar hide + direct-URL gate; Smart Contacts never gated.
check("direct URL gating + Smart Contacts exception", () => {
  const perms = mergePermissions(oldSaved).map((i) =>
    i.featureName === "Expenses" ? { ...i, staffAccess: false } : i);
  assert.equal(hasFeatureAccess(perms, "Expenses", "staff"), false);
  assert.equal(permissionForPath("/dashboard/expenses"), "Expenses");
  assert.equal(permissionForPath("/dashboard/smart-contacts"), null);
  assert.equal(permissionForPath("/dashboard/smart-contacts/import"), null);
  assert.equal(permissionForPath("/dashboard"), null);
  assert.equal(permissionForPath("/dashboard/credit-details"), "Credit Details");
  assert.equal(permissionForPath("/dashboard/tools-hub"), "Tools");
  assert.equal(permissionForPath("/dashboard/settings/tv-management"), "TV Advertisement Management");
  assert.equal(hasFeatureAccess(perms, "Expenses", "admin"), true);
});

console.log(`\n${passed} checks passed`);

/* ---- Round 2: every tool + extra feature + future-proofing ---- */
import { existsSync, readdirSync } from "node:fs";
import {
  buildPermissionCatalog,
  canAccessTool,
  deniedFeatureForPath,
  gatedRoutePrefixes,
  toolPermissionForUrl,
} from "../lib/feature-permissions.ts";
import {
  FEATURE_REGISTRY,
  settingsCardFeatures,
  sidebarFeatures,
  toolFeatures,
} from "../lib/site-features.ts";

const TOOL_NAMES = ["SSLC Percentage","Photo Studio","Passport Size","Translator",
  "Converter Tool","Image To Text","Resume Builder","Customer Forms",
  "Affidavit & Form Writer","Application Writer","Aadhaar Enrollment",
  "Portal Websites","Aadhaar Name Check","PDF Editor","Document Auto Crop",
  "Status Center","DP Creator","AI Poster","PDF Signer","Customer Screen Share",
  "PDF Tools","JPG Tool","PSC Photo","Couple Photo","Name Slip","Break","Lamination & PVC","Travel Desk","SMS Notifications","Tips & Tricks + Aadhaar Desk"];

check("round2: all 28 tools + extras in catalog, defaults preserve access", () => {
  const merged = mergePermissions(oldSaved); // round-1 saved rows only
  assert.equal(merged.length, 87); // base 69 + Data Safety + SMS + Analyzer + Travel + Tips + 13 Free-API ids 79-91 (2027-01-01 final merge)
  for (const name of TOOL_NAMES) {
    const item = merged.find((i) => i.featureName === name);
    assert.ok(item, name);
    // Tools were open to every staff role before: default ON for all.
    assert.deepEqual([item.accountantAccess, item.staffAccess, item.onlineStaffAccess],
      [true, true, true], name);
  }
  for (const name of ["Petty Service","Staff AI Chatbot","Malayalam Calendar & Reminders","Calculator","Cash Counter"]) {
    const item = merged.find((i) => i.featureName === name);
    assert.deepEqual([item.accountantAccess, item.staffAccess, item.onlineStaffAccess],
      [true, true, true], name);
  }
  const qr = merged.find((i) => i.featureName === "Attendance QR");
  assert.deepEqual([qr.accountantAccess, qr.staffAccess, qr.onlineStaffAccess], [false, false, false]);
  // Print Station default unchanged from round 1 (Irfan undecided).
  const ps = merged.find((i) => i.featureName === "Print Station");
  assert.deepEqual([ps.accountantAccess, ps.staffAccess, ps.onlineStaffAccess], [false, false, false]);
  // Fresh Start (clear all accounts): admin-only by default.
  const fs = merged.find((i) => i.featureName === "Fresh Start");
  assert.deepEqual([fs.accountantAccess, fs.staffAccess, fs.onlineStaffAccess], [false, false, false]);
  // SMS Notifications (2027-01-01, staff-access update): ON for
  // every staff role by default like other tools — staff must
  // reach SMS + wallet recharge when admin is not in office.
  // Admin can untick a role; key/master/DLT/cap stay admin-only
  // on the server regardless of this toggle.
  const sms = merged.find((i) => i.featureName === "SMS Notifications");
  assert.deepEqual([sms.accountantAccess, sms.staffAccess, sms.onlineStaffAccess], [true, true, true]);
  assert.equal(permissionForPath("/sms-notifications"), "SMS Notifications");
  assert.equal(permissionForPath("/dashboard/settings/sms"), "SMS Notifications");
  assert.equal(canAccessTool(merged, "SMS Notifications", "staff"), true);
  assert.equal(canAccessTool(merged, "SMS Notifications", "online_staff"), true);
  assert.equal(deniedFeatureForPath(merged, "/dashboard/settings/sms", "staff"), null);
  const smsOff = merged.map((i) => i.featureName === "SMS Notifications" ? { ...i, staffAccess: false } : i);
  assert.equal(canAccessTool(smsOff, "SMS Notifications", "staff"), false);
  assert.equal(deniedFeatureForPath(smsOff, "/dashboard/settings/sms", "staff"), "SMS Notifications");
});

check("round2: tool OFF hides card + blocks direct URL; master OFF blocks all", () => {
  const base = mergePermissions(oldSaved);
  // Card visibility rule used by Tools hub.
  const cardVisible = (perms, url, role) => {
    const permission = toolPermissionForUrl(url);
    return !permission || canAccessTool(perms, permission, role);
  };
  assert.equal(cardVisible(base, "/resume-builder", "staff"), true);
  const resumeOff = base.map((i) => i.featureName === "Resume Builder" ? { ...i, staffAccess: false } : i);
  assert.equal(cardVisible(resumeOff, "/resume-builder", "staff"), false);
  assert.equal(cardVisible(resumeOff, "/resume-builder", "accountant"), true);
  assert.equal(deniedFeatureForPath(resumeOff, "/resume-builder", "staff"), "Resume Builder");
  assert.equal(deniedFeatureForPath(resumeOff, "/dashboard/resume-builder", "staff"), "Resume Builder");
  assert.equal(deniedFeatureForPath(resumeOff, "/resume-builder", "admin"), null);
  // Tools master OFF: hub + every tool blocked, reported as Tools.
  const masterOff = base.map((i) => i.featureName === "Tools" ? { ...i, staffAccess: false } : i);
  assert.equal(deniedFeatureForPath(masterOff, "/dashboard/tools-hub", "staff"), "Tools");
  assert.equal(deniedFeatureForPath(masterOff, "/photo-studio", "staff"), "Tools");
  assert.equal(cardVisible(masterOff, "/photo-studio", "staff"), false);
  // Customer Forms staff page gated, public fill links never gated.
  const formsOff = base.map((i) => i.featureName === "Customer Forms" ? { ...i, staffAccess: false } : i);
  assert.equal(deniedFeatureForPath(formsOff, "/customer-forms-staff", "staff"), "Customer Forms");
  assert.equal(permissionForPath("/customer-forms/income"), null);
  // Customer Screen Share staff page gated, public view link never gated.
  assert.equal(permissionForPath("/customer-screen-share"), "Customer Screen Share");
  assert.equal(permissionForPath("/share-view"), null);
  assert.equal(permissionForPath("/income-affidavit/customer"), null);
  // Public surfaces stay open.
  for (const path of ["/", "/smart-contacts", "/smart-scan", "/tv", "/tv/abc",
    "/attendance/scan", "/dashboard", "/dashboard/smart-contacts"])
    assert.equal(permissionForPath(path), null, path);
  // TV management gated, TV screen not; attendance QR gated, scan not.
  assert.equal(permissionForPath("/dashboard/settings/tv-management"), "TV Advertisement Management");
  assert.equal(permissionForPath("/dashboard/attendance-qr"), "Attendance QR");
  assert.equal(permissionForPath("/print-station-admin"), "Print Station");
});

check("future-proof: registering a dummy new tool auto-creates its toggle", () => {
  const dummy = {
    id: "900", permissionName: "Dummy New Tool", group: "Tools", icon: "sparkles",
    description: "Dummy future tool.", defaults: [true, true, true],
    tool: { id: "dummy", name: "Dummy New Tool", url: "/dummy-new-tool",
      bgColor: "from-blue-500 to-cyan-600", cardDescription: "Dummy" },
  };
  const catalog = buildPermissionCatalog([...FEATURE_REGISTRY, dummy]);
  const toggle = catalog.find((i) => i.featureName === "Dummy New Tool");
  assert.ok(toggle, "toggle auto-created from registry entry");
  assert.deepEqual([toggle.accountantAccess, toggle.staffAccess, toggle.onlineStaffAccess],
    [true, true, true]);
  assert.equal(toolFeatures([...FEATURE_REGISTRY, dummy]).length, 31); // 30 tools + dummy
});

check("future-proof guard: every staff route is registered or public", () => {
  const gated = new Set(gatedRoutePrefixes());
  const publicRoutes = new Set(["/login", "/smart-contacts", "/smart-scan", "/tv", "/share-view",
    "/jobs", // ജോബ് തിരയാം: public source-free announcements; staff sections gated via Notices
    "/news", // ഇന്നത്തെ വാർത്തകൾ: public news; staff control gated via Notices
    "/travel-desk", // Travel Desk customer request page; staff desk gated via Travel Desk tool
    "/dashboard", "/dashboard/smart-contacts"]);
  const pageDirs = (dir, prefix) => readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(`${dir}/${e.name}/page.tsx`))
    .map((e) => `${prefix}/${e.name}`);
  const routes = [...pageDirs("app", ""), ...pageDirs("app/dashboard", "/dashboard")];
  const unregistered = routes.filter((r) => !gated.has(r) && !publicRoutes.has(r));
  assert.deepEqual(unregistered, [],
    `Register these in lib/site-features.ts (or add to public allowlist): ${unregistered.join(", ")}`);
  // Sidebar + Settings cards all derive from registry entries with toggles.
  for (const item of [...sidebarFeatures(), ...settingsCardFeatures()])
    assert.ok(PERMISSION_CATALOG.some((c) => c.featureName === item.permissionName), item.permissionName);
  assert.equal(sidebarFeatures().length, 16);
  assert.equal(settingsCardFeatures().length, 27); // base 22 + Data Safety + SMS + Analyzer + Travel + Free-API cards
  assert.equal(toolFeatures().length, 30); // base 27 + SMS Notifications + Travel Desk + Tips & Aadhaar Desk
});

console.log(`\n${passed} checks passed (round 2 included)`);


/* ---- Round 3: every setting consolidated into Settings ---- */
import { readFileSync } from "node:fs";

check("round3: all settings have an icon card in Settings, grouped", () => {
  const cards = settingsCardFeatures();
  assert.equal(cards.length, 27);
  const titles = cards.map((c) => c.settingsCard.title);
  for (const t of ["Customer Homepage", "Posters & Notices", "Service Forms",
    "Appearance", "Staff Management", "Feature Permissions",
    "Attendance QR Settings", "Service Management", "Print Station — Live Jobs & Settings",
    "TV Management", "Portal Websites — Master", "Smart Contacts Import",
    "Quick Hub & Announcements", "Application Forms — Master", "Connections",
    "Status Center — Custom Links", "Mascot Buddy — 3D അക്ഷയ ചേച്ചി",
    "Homepage Rates — Gold · Currency · Weather", "Form Builder",
    "Fresh Start — Clear All Accounts", "SMS Notifications", "Travel Desk — ടിക്കറ്റ് ബുക്കിംഗ്", "Data Safety / Backup", "Website Analyzer", "Free-API Features — PSC · Deadlines · Fuel · Train"])
    assert.ok(titles.includes(t), t);
  for (const c of cards) {
    assert.ok(c.settingsCard.group, c.settingsCard.title);
    assert.ok(c.icon, c.settingsCard.title);
  }
  const groups = [...new Set(cards.map((c) => c.settingsCard.group))];
  assert.deepEqual(groups, ["Website", "Staff & Access", "Services & Print", "Accounts"]);
  assert.equal(PERMISSION_CATALOG.length, 87);
  const merged = mergePermissions(oldSaved);
  for (const n of ["Attendance QR", "Print Station", "Service Management", "Fresh Start"])
    assert.deepEqual(
      (() => { const i = merged.find((x) => x.featureName === n);
        return [i.accountantAccess, i.staffAccess, i.onlineStaffAccess]; })(),
      [false, false, false], n);
});

check("round3: moved settings routes gated, public pages untouched", () => {
  assert.equal(permissionForPath("/dashboard/settings/attendance-qr"), "Attendance QR");
  assert.equal(permissionForPath("/dashboard/attendance-qr"), "Attendance QR"); // old link
  assert.equal(permissionForPath("/dashboard/settings/print-station"), "Print Station");
  assert.equal(permissionForPath("/print-station-admin"), "Print Station");
  assert.equal(permissionForPath("/dashboard/service-management"), "Service Management");
  // Master-only Settings routes (2026-12-30 audit): gated by their
  // feature, and the Settings cards point at them — not at the full
  // dashboard tools, which keep their own routes.
  assert.equal(permissionForPath("/dashboard/settings/portal-master"), "Portal Websites");
  assert.equal(permissionForPath("/dashboard/settings/application-forms-master"), "Application Forms");
  assert.equal(permissionForPath("/portal-websites"), "Portal Websites");
  assert.equal(permissionForPath("/dashboard/application-forms"), "Application Forms");
  const cardAction = (title) => settingsCardFeatures().find((c) => c.settingsCard.title === title)?.settingsCard.action;
  assert.equal(cardAction("Portal Websites — Master"), "route:/dashboard/settings/portal-master");
  assert.equal(cardAction("Application Forms — Master"), "route:/dashboard/settings/application-forms-master");
  // Public surfaces never gated by the move.
  for (const path of ["/attendance/scan", "/print-station/customer", "/tv",
    "/smart-contacts", "/dashboard/smart-contacts/import", "/"])
    assert.equal(permissionForPath(path), null, path);
  // Travel Desk: staff tool + settings gated, customer page public.
  assert.equal(permissionForPath("/travel-desk-staff"), "Travel Desk");
  assert.equal(permissionForPath("/dashboard/settings/travel-desk"), "Travel Desk");
  assert.equal(permissionForPath("/travel-desk"), null);
});

check("round3: QR + Print settings moved, not duplicated", () => {
  const staffPerf = readFileSync("app/dashboard/staff-performance/page.tsx", "utf8");
  assert.ok(!staffPerf.includes('href="/dashboard/attendance-qr"'),
    "Staff Performance no longer hosts QR settings");
  assert.ok(!staffPerf.includes("attendance-qr"), "QR settings link removed from Staff Performance (Irfan 2026-12-30); Settings only");
  const oldQr = readFileSync("app/dashboard/attendance-qr/page.tsx", "utf8");
  assert.ok(oldQr.includes('redirect("/dashboard/settings/attendance-qr")'));
  const qrPage = readFileSync("app/dashboard/settings/attendance-qr/page.tsx", "utf8");
  assert.ok(qrPage.includes("/api/attendance/settings")); // same save path
  assert.ok(qrPage.includes("/api/attendance/device-pin")); // PIN guard kept
  const printAdmin = readFileSync("app/dashboard/print-station/PrintStationAdmin.tsx", "utf8");
  assert.ok(printAdmin.includes('mode = "jobs"'));
  assert.ok(printAdmin.includes("/api/print-station/settings")); // same save path
  assert.ok(printAdmin.includes("settingsMode && isAdmin")); // save only in Settings
  const printSettings = readFileSync("app/dashboard/settings/print-station/page.tsx", "utf8");
  assert.ok(printSettings.includes('mode="settings"'));
  // Settings page renders the grouped registry cards.
  const settings = readFileSync("app/dashboard/settings/page.tsx", "utf8");
  assert.ok(settings.includes("SETTINGS_GROUPS"));
  assert.ok(settings.includes("settingsCardFeatures()"));
});

// Visitors Count: admin-only by default (Irfan 2026-12-31); admin can
// grant a role later in Feature Permissions.
check("visitors count: OFF for all non-admin roles by default, grantable", () => {
  const base = mergePermissions(null);
  const row = base.find((i) => i.featureName === "Visitors Count");
  assert.ok(row, "Visitors Count listed in Feature Permissions");
  assert.deepEqual(
    [row.accountantAccess, row.staffAccess, row.onlineStaffAccess],
    [false, false, false]);
  assert.equal(hasFeatureAccess(base, "Visitors Count", "admin"), true);
  for (const role of ["accountant", "staff", "onlineStaff"])
    assert.equal(hasFeatureAccess(base, "Visitors Count", role), false, role);
  // Direct URLs map to the permission (layout path gate blocks staff).
  assert.equal(permissionForPath("/dashboard/visitors"), "Visitors Count");
  assert.equal(permissionForPath("/dashboard/settings/visitors-count"), "Visitors Count");
  // Homepage stays public, never gated.
  assert.equal(permissionForPath("/"), null);
  // Admin ticks Staff ON -> that role sees card/page, others still OFF.
  const granted = base.map((i) => i.featureName === "Visitors Count"
    ? { ...i, staffAccess: true } : i);
  assert.equal(hasFeatureAccess(granted, "Visitors Count", "staff"), true);
  assert.equal(hasFeatureAccess(granted, "Visitors Count", "accountant"), false);
  assert.equal(hasFeatureAccess(granted, "Visitors Count", "onlineStaff"), false);
});

console.log(`\n${passed} checks passed (round 3 included)`);
