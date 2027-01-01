/* Dummy-data tests: Drive Storage Pool routing/quota/tally.
   Run: node scripts/test-drive-storage-pool.mjs
   No real Drive/accounts touched. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  choosePoolAccount,
  formatGb,
  isDriveStorageError,
  normalizeDrivePoolConfig,
  parseDriveQuota,
  poolRoutingActive,
  poolTotals,
  quotaStatus,
  rankPoolAccounts,
} from "../lib/drive-storage-pool-core.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const GB = 1e9;
const acct = (id, usedGb, opts = {}) => ({
  id,
  active: !!opts.active,
  error: opts.error || null,
  quota: opts.noQuota ? null : parseDriveQuota({
    storageQuota: { limit: String(15 * GB), usage: String(usedGb * GB) },
  }),
});

check("quota parse: limit/used/free/percent exact", () => {
  const q = parseDriveQuota({ storageQuota: { limit: "15000000000", usage: "12800000000" } });
  assert.equal(q.limitBytes, 15 * GB);
  assert.equal(q.usedBytes, 12.8 * GB);
  assert.equal(q.freeBytes, 2.2 * GB);
  assert.ok(Math.abs(q.usedPercent - 85.3333) < 0.001);
});

check("quota parse: unlimited (no limit) and missing usage throws", () => {
  const q = parseDriveQuota({ storageQuota: { usage: "5000000000" } });
  assert.equal(q.limitBytes, null);
  assert.equal(q.freeBytes, null);
  assert.throws(() => parseDriveQuota({ storageQuota: {} }));
  assert.throws(() => parseDriveQuota(null));
});

check("pool totals tally exactly (demo numbers 60/36.5/23.5)", () => {
  const t = poolTotals([acct("a", 12.8), acct("b", 6.4), acct("c", 3.1), acct("d", 14.2)]);
  assert.equal(t.limitBytes, 60 * GB);
  assert.equal(t.usedBytes, 36.5 * GB);
  assert.equal(t.freeBytes, 23.5 * GB);
  assert.equal(t.countedCount, 4);
});

check("totals skip error/no-quota and flag unlimited", () => {
  const t = poolTotals([
    acct("a", 5),
    acct("b", 5, { noQuota: true, error: "x" }),
    { id: "c", quota: parseDriveQuota({ storageQuota: { usage: "1000" } }), error: null },
  ]);
  assert.equal(t.limitBytes, 15 * GB);
  assert.equal(t.countedCount, 1);
  assert.equal(t.hasUnlimited, true);
  assert.equal(t.accountCount, 3);
});

check("routing picks most free that fits whole job", () => {
  const accounts = [acct("main", 12.8, { active: true }), acct("print2", 6.4), acct("backup", 3.1), acct("forms", 14.2)];
  assert.equal(choosePoolAccount(accounts, 45e6).id, "backup");
  assert.equal(choosePoolAccount(accounts, 1.2 * GB).id, "backup");
  // 10 GB fits only backup (11.9 free)
  assert.equal(choosePoolAccount(accounts, 10 * GB).id, "backup");
  // 12 GB fits none
  assert.equal(choosePoolAccount(accounts, 12 * GB), null);
});

check("routing switches when freest fills; skips error accounts", () => {
  const accounts = [acct("main", 12.8), acct("print2", 6.4), acct("backup", 14.6), acct("forms", 14.2)];
  assert.equal(choosePoolAccount(accounts, 2e6).id, "print2");
  const withError = [acct("backup", 1, { error: "quota failed" }), acct("print2", 6.4)];
  assert.equal(choosePoolAccount(withError, 2e6).id, "print2");
});

check("tie-break deterministic: active first, then id", () => {
  const accounts = [acct("z", 5), acct("a", 5), acct("m", 5, { active: true })];
  assert.deepEqual(rankPoolAccounts(accounts, 1e6).map((x) => x.id), ["m", "a", "z"]);
});

check("manual/single-account = no pool routing", () => {
  const on = normalizeDrivePoolConfig(null);
  assert.equal(on.autoSplit, true);
  assert.equal(poolRoutingActive(on, 1, "printStation"), false);
  assert.equal(poolRoutingActive(on, 2, "printStation"), true);
  assert.equal(poolRoutingActive({ ...on, autoSplit: false }, 4, "printStation"), false);
  assert.equal(poolRoutingActive(on, 4, "customerForms"), false);
  // stored true for deferred scopes is never honoured yet
  assert.equal(normalizeDrivePoolConfig({ scope: { customerForms: true, staffReports: true } }).scope.customerForms, false);
});

check("quota status thresholds 90/97", () => {
  assert.equal(quotaStatus(acct("a", 13.4).quota), "ok");
  assert.equal(quotaStatus(acct("a", 13.5).quota), "almost-full");
  assert.equal(quotaStatus(acct("a", 14.6).quota), "full");
  assert.equal(quotaStatus(null), "unknown");
});

check("storage error detection (retry only on quota)", () => {
  assert.equal(isDriveStorageError(403, "storageQuotaExceeded"), true);
  assert.equal(isDriveStorageError(403, "The user's Drive storage quota has been exceeded."), true);
  assert.equal(isDriveStorageError(500, "backend error"), false);
  assert.equal(isDriveStorageError(403, "permission denied"), false);
});

check("formatGb", () => {
  assert.equal(formatGb(60 * GB), "60.0 GB");
  assert.equal(formatGb(23.5 * GB), "23.5 GB");
  assert.equal(formatGb(45e6), "45 MB");
  assert.equal(formatGb(null), "Unlimited");
});

check("wiring: upload candidates, cleanup all accounts, migration, registry, light UI", () => {
  const drive = readFileSync("lib/print-station-drive.ts", "utf8");
  assert.match(drive, /getDrivePoolUploadCandidates/);
  assert.match(drive, /about\?fields=storageQuota/);
  assert.match(drive, /poolRoutingActive\(pool, connections\.length, "printStation"\)/);
  const upload = readFileSync("app/api/print-station/customer/upload/route.ts", "utf8");
  assert.match(upload, /drive_account_id: connection\.id/);
  assert.match(upload, /isDriveStorageError/);
  const migration = readFileSync("supabase/migrations/20270101_drive_storage_pool.sql", "utf8");
  assert.match(migration, /add column if not exists drive_account_id/);
  const features = readFileSync("lib/site-features.ts", "utf8");
  assert.match(features, /permissionName: "Drive Storage Pool"/);
  const page = readFileSync("app/dashboard/settings/connections/page.tsx", "utf8");
  assert.match(page, /Drive Storage Pool/);
  assert.match(page, /from-sky-50 via-white to-teal-50/);
  assert.match(page, /API key ഓരോ mail-നും വേണ്ട/);
  assert.match(page, /Password \/ OTP site-ൽ ഒരിക്കലും type ചെയ്യരുത്/);
});

console.log(`\n${passed} checks passed`);
