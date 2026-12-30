/* Dummy-data tally tests for Staff Performance redesign (2026-12-30).
   Run: node scripts/test-staff-performance.mjs — fake staff/figures only.
   Transpiles the real reporting.ts math (no copy) and checks the numbers
   the redesigned page shows: attendance, late, credit, salary/bonus,
   per-staff totals. Page layout changes must not move any figure. */
import assert from "node:assert";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";

const root = new URL("..", import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), "sp-test-"));
const files = [
  "app/dashboard/staff-performance/reporting.ts",
  "app/dashboard/staff-performance/utils.ts",
  "app/dashboard/staff-performance/types.ts",
  "app/dashboard/lib/billingLedger.ts",
];
for (const f of files) {
  const src = readFileSync(join(root, f), "utf8");
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const dest = join(out, f.replace(/\.ts$/, ".js"));
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, outputText.replace(/\.ts(["'])/g, ".js$1")); // .ts-extension imports -> transpiled .js
}
const require = createRequire(import.meta.url);
const R = require(join(out, "app/dashboard/staff-performance/reporting.js"));

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

// Dec 2026: 1 Tue ... Sundays 6,13,20,27. Holiday dummy: 25 Dec.
const holidays = [{ date: "2026-12-25", name: "Dummy Holiday" }];
const logs = [
  { staffName: "DEMO ASHA", timestamp: "2026-12-01T09:55:00", loginTime: "09:55 AM" },
  { staffName: "DEMO ASHA", timestamp: "2026-12-02T10:12:00", loginTime: "10:12 AM" }, // 12 late
  { staffName: "DEMO ASHA", timestamp: "2026-12-03T10:00:00", loginTime: "10:00 AM" }, // 0 late
  { staffName: "DEMO ASHA", timestamp: "2026-12-06T09:50:00", loginTime: "09:50 AM" }, // Sunday
  { staffName: "DEMO BIJU", timestamp: "2026-12-01T10:30:00", loginTime: "10:30 AM" }, // 30 late
  { staffName: "DEMO BIJU", timestamp: "2026-12-02T09:59:00", loginTime: "09:59 AM" },
];

check("working days exclude Sundays + holidays + future", () => {
  // 1-10 Dec 2026: Sundays 6 only => 9 working days (holiday 25 outside)
  assert.equal(R.workingDaysBetween("2026-12-01", "2026-12-10", holidays), 9);
  // full Dec: 31 - 4 Sundays - 1 holiday = 26, capped at today if earlier
  assert.equal(R.workingDaysBetween("2026-12-01", "2026-12-31", holidays, new Date(2026, 11, 31)), 26);
});

check("attendance per person: present/absent/%/late (All-Staff sums people)", () => {
  const s = R.attendanceSummaries(logs, "2026-12-01", "2026-12-10", holidays, ["DEMO ASHA", "DEMO BIJU"]);
  const asha = s.find((x) => x.staffName === "DEMO ASHA");
  const biju = s.find((x) => x.staffName === "DEMO BIJU");
  assert.equal(asha.workingDays, 9);
  assert.equal(asha.presentWorkingDays, 3); // Sunday mark not a working day
  assert.equal(asha.absentDays, 6);
  assert.equal(asha.attendancePercent, 33);
  assert.equal(asha.lateDays, 1);
  assert.equal(asha.totalLateMinutes, 12); // after 10:00, no grace
  assert.equal(biju.presentWorkingDays, 2);
  assert.equal(biju.totalLateMinutes, 30);
  // All-Staff card math = per-person sum
  assert.equal(s.reduce((a, x) => a + x.presentWorkingDays, 0), 5);
  assert.equal(s.reduce((a, x) => a + x.totalLateMinutes, 0), 42);
});

const records = [
  { billId: "b1", staffName: "DEMO ASHA", date: "2026-12-30", totalServices: 2, departmentFee: 100, serviceCharge: 300, cashAmount: 400, gpayUpiAmount: 0, totalAmount: 400 },
  { billId: "b2", staffName: "DEMO ASHA", date: "2026-12-15", totalServices: 1, departmentFee: 50, serviceCharge: 200, cashAmount: 0, gpayUpiAmount: 250, totalAmount: 250 },
  { billId: "b2", staffName: "DEMO ASHA", date: "2026-12-15", totalServices: 1, departmentFee: 50, serviceCharge: 200, cashAmount: 0, gpayUpiAmount: 250, totalAmount: 250 }, // duplicate id
  { billId: "b3", staffName: "DEMO BIJU", date: "2026-12-30", totalServices: 3, departmentFee: 80, serviceCharge: 120, cashAmount: 200, gpayUpiAmount: 0, totalAmount: 200 },
  { billId: "b4", staffName: "DEMO BIJU", date: "2026-11-20", totalServices: 1, departmentFee: 40, serviceCharge: 60, cashAmount: 100, gpayUpiAmount: 0, totalAmount: 100 },
];

check("staff totals dedupe bills and tally dept/service/total", () => {
  const dec = R.staffTotals(records, "2026-12-01", "2026-12-31");
  const asha = dec.find((x) => x.staffName === "DEMO ASHA");
  assert.equal(asha.bills, 2);
  assert.equal(asha.services, 3);
  assert.equal(asha.deptFee, 150);
  assert.equal(asha.serviceCharge, 500);
  assert.equal(asha.totalAmount, 650);
  const allCharge = dec.reduce((a, x) => a + x.serviceCharge, 0);
  assert.equal(allCharge, 620);
});

check("credit pending = still owed only, period-scoped", () => {
  const bills = [
    { billId: "c1", staffName: "DEMO ASHA", date: "2026-12-30", owedAmount: 150 },
    { billId: "c2", staffName: "DEMO ASHA", date: "2026-12-10", owedAmount: 0 }, // settled
    { billId: "c3", staffName: "DEMO BIJU", date: "2026-11-05", owedAmount: 90 },
  ];
  const dec = R.creditOutstanding(bills, "2026-12-01", "2026-12-31");
  assert.equal(dec.periodAmount, 150);
  assert.equal(dec.periodCount, 1);
  assert.equal(dec.totalAmount, 240);
});

check("salary/bonus formula unchanged: 5% x max(serviceCharge - basic, 0)", () => {
  assert.deepEqual(R.salaryFor(30000, 10000), { basic: 10000, bonus: 1000, final: 11000 });
  assert.deepEqual(R.salaryFor(8000, 10000), { basic: 10000, bonus: 0, final: 10000 });
  const range = R.salaryForRange(records, "DEMO ASHA", 100, "2026-12-01", "2026-12-31");
  assert.equal(range.serviceCharge, 500);
  assert.equal(range.bonus, 20); // 5% of (500-100)
  assert.equal(range.final, 120);
});

check("expenses in range total", () => {
  const e = R.expensesInRange(
    [{ date: "2026-12-05", amount: 70 }, { date: "2026-11-05", amount: 30 }],
    "2026-12-01", "2026-12-31"
  );
  assert.equal(e.total, 70);
  assert.equal(e.rows.length, 1);
});

// Layout regression guards: the two dead controls found in the audit stay fixed.
const page = readFileSync(join(root, "app/dashboard/staff-performance/page.tsx"), "utf8");
check("search input is rendered and wired to searchQuery", () => {
  assert.ok(page.includes("setSearchQuery(e.target.value)"));
  assert.ok(page.includes('placeholder="Search customer / phone…"'));
});
check("Salary History modal is rendered (button no longer dead)", () => {
  assert.ok(page.includes("<SalaryHistoryModal"));
  assert.ok(page.includes("isOpen={salaryHistoryOpen}"));
});
check("all five sections kept with same names", () => {
  for (const name of ["Pending Bills", "Billed Services", "Attendance", "Salary Summary", "Report"])
    assert.ok(page.includes(`label: "${name}"`), name);
  assert.ok(page.includes("Monthly Backup Report")); // admin export kept, inside Report
  // QR settings live in Settings only (Irfan, 2026-12-30): no duplicate link here,
  // and the Settings registry card/route must remain.
  assert.ok(!page.includes("/dashboard/settings/attendance-qr"));
  const registry = readFileSync(join(root, "lib/site-features.ts"), "utf8");
  assert.ok(registry.includes('title: "Attendance QR Settings"'));
  assert.ok(registry.includes('"/dashboard/settings/attendance-qr"'));
});
check("role lock preserved: non-admin staff select disabled + report locked", () => {
  assert.ok(page.includes("disabled={!!currentUser && !isAdmin}"));
  assert.ok(page.includes("staffLocked={!!currentUser && !isAdmin}"));
});

console.log(`\n${passed} checks passed`);
