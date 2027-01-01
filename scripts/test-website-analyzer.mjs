/* Dummy-data logic tests for Website Analyzer (2027-01-01).
   Run: node scripts/test-website-analyzer.mjs */
import assert from "node:assert";
import {
  aggregateUsage,
  approxSmsLeft,
  buildAlerts,
  classifyError,
  classifyUsage,
  errorFingerprint,
  expiryDaysLeft,
  healthScore,
  sanitizeAnalyzerSettings,
  sanitizeErrorMessage,
  sanitizeRenewals,
} from "../lib/website-analyzer-core.ts";
import {
  PERMISSION_CATALOG,
  hasFeatureAccess,
  mergePermissions,
  permissionForPath,
} from "../lib/feature-permissions.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

check("registry: Website Analyzer id 75, admin-only defaults, route gated", () => {
  const entry = PERMISSION_CATALOG.find((i) => i.featureName === "Website Analyzer");
  assert.ok(entry, "catalog entry exists");
  assert.equal(entry.id, "75");
  assert.deepEqual(
    [entry.accountantAccess, entry.staffAccess, entry.onlineStaffAccess],
    [false, false, false],
  );
  assert.equal(permissionForPath("/dashboard/settings/website-analyzer"), "Website Analyzer");
  const perms = mergePermissions(null);
  assert.equal(hasFeatureAccess(perms, "Website Analyzer", "admin"), true);
  assert.equal(hasFeatureAccess(perms, "Website Analyzer", "staff"), false);
  assert.equal(hasFeatureAccess(perms, "Website Analyzer", "accountant"), false);
});

check("settings sanitize: defaults + allowed values only", () => {
  const s = sanitizeAnalyzerSettings({ deadDays: 17, retentionDays: 999, trackingEnabled: false });
  assert.equal(s.deadDays, 45);
  assert.equal(s.retentionDays, 180);
  assert.equal(s.trackingEnabled, false);
  assert.equal(sanitizeAnalyzerSettings({ deadDays: 30 }).deadDays, 30);
});

check("status classification incl. new-tracking honesty", () => {
  assert.equal(classifyUsage({ week: 9, month: 30, total: 90, daysSinceUse: 0, deadDays: 45, trackingDays: 60 }), "daily");
  assert.equal(classifyUsage({ week: 1, month: 2, total: 10, daysSinceUse: 3, deadDays: 45, trackingDays: 60 }), "occasional");
  assert.equal(classifyUsage({ week: 0, month: 1, total: 4, daysSinceUse: 20, deadDays: 45, trackingDays: 60 }), "rare");
  assert.equal(classifyUsage({ week: 0, month: 0, total: 4, daysSinceUse: 50, deadDays: 45, trackingDays: 60 }), "dead");
  // Never used, but tracking only ran 3 days: not dead yet.
  assert.equal(classifyUsage({ week: 0, month: 0, total: 0, daysSinceUse: null, deadDays: 45, trackingDays: 3 }), "never");
  assert.equal(classifyUsage({ week: 0, month: 0, total: 0, daysSinceUse: null, deadDays: 45, trackingDays: 50 }), "dead");
});

check("aggregateUsage: periods, totals, all features listed", () => {
  const features = [
    { id: "1", name: "Service Entry", group: "Services" },
    { id: "2", name: "Break", group: "Tools" },
  ];
  const rows = [
    { featureId: "1", featureName: "Service Entry", date: "2027-01-01", staffKey: "a", count: 5, lastUsedAt: "2027-01-01T05:00:00Z" },
    { featureId: "1", featureName: "Service Entry", date: "2026-12-30", staffKey: "a", count: 3, lastUsedAt: "2026-12-30T05:00:00Z" },
    { featureId: "1", featureName: "Service Entry", date: "2026-11-01", staffKey: "b", count: 7, lastUsedAt: "2026-11-01T05:00:00Z" },
  ];
  const out = aggregateUsage(features, rows, "2027-01-01", 45, "2026-11-01");
  assert.equal(out.length, 2);
  assert.equal(out[0].today, 5);
  assert.equal(out[0].week, 8);
  assert.equal(out[0].month, 8);
  assert.equal(out[0].quarter, 15);
  assert.equal(out[0].total, 15);
  assert.equal(out[0].status, "daily");
  assert.equal(out[1].total, 0);
  assert.equal(out[1].status, "dead"); // tracking ran 62 days
});

check("error sanitize strips customer data", () => {
  const s = sanitizeErrorMessage(
    "Failed for customer: Ramesh mobile: 9447906582 mail a@b.com https://x.in/a?token=secret123 aadhaar 123456789012",
  );
  assert.ok(!s.includes("9447906582"), s);
  assert.ok(!s.includes("a@b.com"), s);
  assert.ok(!s.includes("secret123"), s);
  assert.ok(!s.includes("123456789012"), s);
  assert.ok(s.length <= 300);
});

check("error classify + grouping fingerprint", () => {
  assert.equal(classifyError("RESOURCE_EXHAUSTED quota"), "ai-quota");
  assert.equal(classifyError("storageQuotaExceeded"), "storage-full");
  assert.equal(classifyError("Request timeout after 30s"), "timeout");
  assert.equal(classifyError("401 Unauthorized api key"), "key");
  assert.equal(classifyError("Failed to fetch"), "network");
  assert.equal(classifyError("Something odd"), "other");
  const a = errorFingerprint("AI Poster", "ai-quota", "Quota exceeded 429 retry 12");
  const b = errorFingerprint("AI Poster", "ai-quota", "Quota exceeded 500 retry 99");
  assert.equal(a, b);
});

check("health score formula", () => {
  assert.equal(healthScore({ totalFeatures: 71, deadCount: 0, newErrorKinds: 0, errorCountWeek: 0, walletTallyOk: true, lowBalanceAlertCount: 0 }), 100);
  // 2 dead (-8), 1 error kind (-6), 3 occurrences (-3), tally ok, 1 alert (-3) = 80
  assert.equal(healthScore({ totalFeatures: 71, deadCount: 2, newErrorKinds: 1, errorCountWeek: 3, walletTallyOk: true, lowBalanceAlertCount: 1 }), 80);
  assert.equal(healthScore({ totalFeatures: 71, deadCount: 99, newErrorKinds: 99, errorCountWeek: 99, walletTallyOk: false, lowBalanceAlertCount: 99 }), 19);
});

check("approx SMS + expiry countdown + renewals sanitize", () => {
  assert.equal(approxSmsLeft(248.5, 0.25), 994);
  assert.equal(approxSmsLeft(null, 0.25), null);
  assert.equal(expiryDaysLeft("2027-01-31", "2027-01-01"), 30);
  assert.equal(expiryDaysLeft("2026-12-31", "2027-01-01"), -1);
  const r = sanitizeRenewals([
    { id: "1", label: "Domain", date: "2027-06-01" },
    { label: "", date: "2027-06-01" },
    { label: "Bad", date: "tomorrow" },
  ]);
  assert.equal(r.length, 1);
});

check("alerts: sms low, drive, db, renewal, errors", () => {
  const alerts = buildAlerts({
    smsBalance: 50, smsLowThreshold: 100,
    driveUsedPercent: 95, aiQuotaErrorRecent: true,
    dbUsedPercent: 75,
    renewals: [{ id: "d", label: "Domain", date: "2027-01-20", note: "" }],
    todayKey: "2027-01-01", newErrorKinds: 2,
  });
  const ids = alerts.map((a) => a.id);
  for (const id of ["sms-low", "drive-full", "ai-quota", "db-full", "renewal-d", "errors"])
    assert.ok(ids.includes(id), id);
  const none = buildAlerts({
    smsBalance: 500, smsLowThreshold: 100, driveUsedPercent: 40,
    aiQuotaErrorRecent: false, dbUsedPercent: 20, renewals: [],
    todayKey: "2027-01-01", newErrorKinds: 0,
  });
  assert.equal(none.length, 0);
});

console.log(`\nWebsite Analyzer tests: ${passed}/${passed} passed`);
