/* Dummy-data logic tests for Data Safety / Backup (2027-01-01).
   Run: node scripts/test-data-safety.mjs */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  BACKUP_EXCLUDED_TABLES,
  BACKUP_TABLES,
  DB_LIMIT_BYTES,
  backupFilename,
  backupsToDelete,
  growthProjection,
  growthScenarios,
  isBackupFilename,
  istWeekKey,
  nextWeeklyBackupAt,
  sanitizeChecklist,
  usageLevel,
  usagePercent,
  weeklyBackupDue,
} from "../lib/data-safety-core.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

check("backup filename IST", () => {
  // 2027-01-01T04:00Z = 09:30 IST
  assert.equal(backupFilename(new Date("2027-01-01T04:00:00Z")), "akshaya-backup-20270101-0930.json");
  assert.equal(isBackupFilename("akshaya-backup-20270101-0930.json"), true);
  assert.equal(isBackupFilename("akshaya-backup-20270101.json"), false);
  assert.equal(isBackupFilename("customer-photo.jpg"), false);
  assert.equal(isBackupFilename("akshaya-backup-20270101-0930.json.exe"), false);
});

check("usage percent + levels", () => {
  assert.equal(usagePercent(0), 0);
  assert.equal(usagePercent(DB_LIMIT_BYTES / 2), 50);
  assert.equal(usagePercent(DB_LIMIT_BYTES * 2), 100);
  assert.equal(usageLevel(69.9), "safe");
  assert.equal(usageLevel(70), "watch");
  assert.equal(usageLevel(89.9), "watch");
  assert.equal(usageLevel(90), "urgent");
});

check("weekly skip logic (IST week)", () => {
  const sunday = new Date("2027-01-03T15:00:00Z"); // Sun 20:30 IST
  assert.equal(weeklyBackupDue(null, sunday), true);
  assert.equal(weeklyBackupDue("2027-01-03T10:00:00Z", sunday), false); // same IST week
  assert.equal(weeklyBackupDue("2026-12-27T15:00:00Z", sunday), true); // last week
  assert.equal(istWeekKey(new Date("2027-01-03T15:00:00Z")), istWeekKey(new Date("2027-01-02T10:00:00Z")));
});

check("next weekly backup = Sunday 20:30 IST", () => {
  const next = nextWeeklyBackupAt(new Date("2027-01-01T04:00:00Z")); // Fri
  assert.equal(next.toISOString(), "2027-01-03T15:00:00.000Z");
  const after = nextWeeklyBackupAt(new Date("2027-01-03T15:00:01Z"));
  assert.equal(after.toISOString(), "2027-01-10T15:00:00.000Z");
});

check("retention deletes only old backup files", () => {
  const files = [
    ...Array.from({ length: 10 }, (_, i) => ({
      id: String(i),
      name: `akshaya-backup-202701${String(i + 1).padStart(2, "0")}-2030.json`,
    })),
    { id: "x", name: "important-customer-file.pdf" },
    { id: "y", name: "akshaya-backup-notes.txt" },
  ];
  const del = backupsToDelete(files, 8);
  assert.equal(del.length, 2);
  assert.ok(del.every((f) => isBackupFilename(f.name)));
  assert.ok(!del.some((f) => f.id === "x" || f.id === "y"));
});

check("secret tables excluded, staff password column excluded", () => {
  const included = new Set(BACKUP_TABLES.map((t) => t.table));
  for (const excluded of BACKUP_EXCLUDED_TABLES) assert.ok(!included.has(excluded), excluded);
  const staff = BACKUP_TABLES.find((t) => t.table === "staff");
  assert.ok(staff.columns && !staff.columns.includes("password"));
});

check("growth projection honest with few measurements", () => {
  assert.equal(growthProjection([], 10 * 1024 * 1024).growthPerMonthBytes, null);
  assert.equal(
    growthProjection([{ created_at: "2027-01-03T15:00:00Z", db_size_bytes: 10_000_000 }], 10_000_000)
      .yearsToFull,
    null,
  );
  // 2 measurements 28 days apart, +2 MB => ~2.17 MB/month
  const p = growthProjection(
    [
      { created_at: "2027-01-03T15:00:00Z", db_size_bytes: 10 * 1024 * 1024 },
      { created_at: "2027-01-31T15:00:00Z", db_size_bytes: 12 * 1024 * 1024 },
    ],
    12 * 1024 * 1024,
  );
  assert.ok(p.growthPerMonthBytes > 2 * 1024 * 1024);
  assert.ok(p.yearsToFull > 15 && p.yearsToFull < 25);
  const scenarios = growthScenarios(12 * 1024 * 1024);
  assert.equal(scenarios.length, 3);
  assert.ok(scenarios[0].years > scenarios[2].years);
});

check("checklist sanitize", () => {
  const c = sanitizeChecklist({ "supabase-2fa": true, bogus: true });
  assert.equal(c["supabase-2fa"], true);
  assert.equal(c["vercel-2fa"], false);
  assert.equal("bogus" in c, false);
});

check("registry: admin-only default + settings card + route", () => {
  const registry = readFileSync(new URL("../lib/site-features.ts", import.meta.url), "utf8");
  const entry = registry.slice(registry.indexOf('"Data Safety / Backup"'));
  assert.ok(entry.includes("defaults: OFF"));
  assert.ok(entry.includes('routes: ["/data-safety"]'));
  assert.ok(entry.includes('action: "route:/data-safety"'));
  const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.ok(vercel.crons.some((c) => c.path === "/api/cron/data-backup" && c.schedule === "0 15 * * 0"));
});

check("no restore/overwrite path in server module", () => {
  const server = readFileSync(new URL("../lib/data-safety-server.ts", import.meta.url), "utf8");
  assert.ok(!/\.delete\(\)/.test(server.replace(/method: "DELETE"/g, "")), "no table deletes");
  assert.ok(!/function restore|export async function restore/.test(server));
});

console.log(`\n${passed} passed`);
