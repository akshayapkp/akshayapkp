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
