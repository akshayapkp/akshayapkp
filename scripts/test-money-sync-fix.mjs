/* Dummy-data tests for the 2027-01-01 money/sync/attendance fixes:
   1. Edit / credit-settle rows never resurrect in the union sync merge
      (billVersion pruning + scoped billingTombstones), incl. the
      two-PC same-draft completed marker.
   2. Dashboard punch late minutes after 10:00 IST recorded like QR;
      old dashboard rows (stored 0) re-derived in reporting.
   3. Overpayment cap: cash + gpay <= payable.
   4. Credit-settle attribution: original staff keeps bill/bonus/date,
      settler only records the payment (settledBy).
   Run: node scripts/test-money-sync-fix.mjs — fake staff/figures only. */
import assert from "node:assert";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";

const root = new URL("..", import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), "money-sync-fix-"));
const files = [
  "app/dashboard/lib/billingLedger.ts",
  "app/dashboard/staff-performance/reporting.ts",
  "app/dashboard/staff-performance/utils.ts",
  "app/dashboard/staff-performance/types.ts",
  "lib/attendance-core.ts",
];
for (const f of files) {
  const src = readFileSync(join(root, f), "utf8");
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const dest = join(out, f.replace(/\.ts$/, ".js"));
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, outputText.replace(/\.ts(["'])/g, ".js$1"));
}
const require = createRequire(import.meta.url);
const L = require(join(out, "app/dashboard/lib/billingLedger.js"));
const R = require(join(out, "app/dashboard/staff-performance/reporting.js"));
const A = require(join(out, "lib/attendance-core.js"));

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

/* ---- 1. Sync resurrection after edit ---- */
const oldEntries = [
  { id: "SE-old-1", billId: "BILL-1", serviceName: "PAN", totalAmount: 500, receivedAmount: 300, pendingAmount: 200, staffName: "DEMO ASHA" },
  { id: "SE-old-2", billId: "BILL-1", serviceName: "Photo", totalAmount: 100, receivedAmount: 0, pendingAmount: 0, staffName: "DEMO ASHA" },
];
const newEntries = [
  { id: "SE-new-1", billId: "BILL-1", serviceName: "PAN", totalAmount: 600, receivedAmount: 600, pendingAmount: 0, staffName: "DEMO ASHA", billVersion: 2, billUpdatedAt: 2000 },
];

check("edit rewrite: stale PC rows do not resurrect (version pruning)", () => {
  // PC-A edited (v2 rows). PC-B still holds the old rows and syncs:
  // union merge + finalize must keep ONLY the v2 rewrite.
  const merged = L.mergeBillingArrays(newEntries, oldEntries, "serviceEntries");
  const finalized = L.finalizeBillingStore({ serviceEntries: merged });
  assert.deepEqual(finalized.serviceEntries.map((e) => e.id), ["SE-new-1"]);
  // Reverse direction (stale central, edited local) is identical.
  const merged2 = L.mergeBillingArrays(oldEntries, newEntries, "serviceEntries");
  assert.deepEqual(
    L.finalizeBillingStore({ serviceEntries: merged2 }).serviceEntries.map((e) => e.id),
    ["SE-new-1"],
  );
  // Money sums once, not old + new.
  const total = finalized.serviceEntries.reduce((s, e) => s + e.receivedAmount, 0);
  assert.equal(total, 600);
});

check("edit rewrite: tombstones kill old row ids even without versions", () => {
  const tombstones = oldEntries.map((e) =>
    L.makeBillingTombstone("serviceEntries", e.id, { billId: "BILL-1", version: 2, reason: "bill-edited" }));
  const finalized = L.finalizeBillingStore({
    serviceEntries: [...oldEntries, ...newEntries],
    billingTombstones: tombstones,
  });
  assert.deepEqual(finalized.serviceEntries.map((e) => e.id), ["SE-new-1"]);
});

check("legacy bills with no version anywhere are untouched", () => {
  const legacy = [
    { id: "SE-a", billId: "BILL-OLD", totalAmount: 100 },
    { id: "SE-b", billId: "BILL-OLD", totalAmount: 50 },
  ];
  assert.equal(L.finalizeBillingStore({ serviceEntries: legacy }).serviceEntries.length, 2);
});

check("same-id rows: newer billVersion wins from either side", () => {
  const v1 = [{ id: "PERF-B1", billId: "B1", staffName: "DEMO ASHA", billVersion: 1, billUpdatedAt: 1000, balance: 200 }];
  const v2 = [{ id: "PERF-B1", billId: "B1", staffName: "DEMO ASHA", billVersion: 2, billUpdatedAt: 2000, balance: 0 }];
  assert.equal(L.mergeBillingArrays(v1, v2, "performanceRecords")[0].balance, 0);
  assert.equal(L.mergeBillingArrays(v2, v1, "performanceRecords", { localWins: false })[0].balance, 0);
  // Tie: caller's preference still applies (managedServices rule).
  const a = [{ id: "S1", name: "PAN" }];
  const b = [{ id: "S1", name: "PAN edited" }];
  assert.equal(L.mergeBillingArrays(a, b, "managedServices", { localWins: false })[0].name, "PAN");
  assert.equal(L.mergeBillingArrays(a, b, "managedServices", { localWins: true })[0].name, "PAN edited");
});

check("credit fully settled: credit row never resurrects; re-credit survives", () => {
  const creditV1 = [{ id: "BILL-1", billId: "BILL-1", owedAmount: 200, staffName: "DEMO ASHA", billVersion: 1, billUpdatedAt: 1000 }];
  const settleTomb = [L.makeBillingTombstone("smart_akshaya_bills", "BILL-1", {
    billId: "BILL-1", version: 2, reason: "credit-settled",
  })];
  // Stale PC pushes the old credit row back in the union merge.
  const merged = L.mergeBillingArrays(creditV1, [], "smart_akshaya_bills");
  const finalized = L.finalizeBillingStore({
    smart_akshaya_bills: merged, billingTombstones: settleTomb,
  });
  assert.equal(finalized.smart_akshaya_bills.length, 0);
  // Later admin edit puts the bill back into credit at v3: the v2
  // tombstone must NOT kill the newer credit row.
  const creditV3 = [{ id: "BILL-1", billId: "BILL-1", owedAmount: 50, staffName: "DEMO ASHA", billVersion: 3, billUpdatedAt: 3000 }];
  const refinalized = L.finalizeBillingStore({
    smart_akshaya_bills: creditV3, billingTombstones: settleTomb,
  });
  assert.equal(refinalized.smart_akshaya_bills.length, 1);
  assert.equal(refinalized.smart_akshaya_bills[0].owedAmount, 50);
});

check("two PCs, same draft: completed marker removes draft, keeps bill", () => {
  const draft = [{ id: "SB-1", billId: "SB-1", status: "draft", totalAmount: 500, billVersion: 1 }];
  const completedEntries = [
    { id: "SE-c1", billId: "SB-1", totalAmount: 500, receivedAmount: 500, billVersion: 2, billUpdatedAt: 2000 },
  ];
  const tombstones = [L.makeBillingTombstone("savedBillsList", "SB-1", {
    billId: "SB-1", version: 2, reason: "draft-completed",
  })];
  // Second PC syncs after the first completed the draft.
  const finalized = L.finalizeBillingStore({
    savedBillsList: L.mergeBillingArrays([], draft, "savedBillsList"),
    serviceEntries: completedEntries,
    billingTombstones: tombstones,
  });
  assert.equal(finalized.savedBillsList.length, 0); // cannot complete again
  assert.equal(finalized.serviceEntries.length, 1); // completed bill intact
  // The pre-complete guard on the second PC sees the marker.
  assert.equal(L.isRowTombstoned({ id: "SB-1" }, "savedBillsList", tombstones), true);
  assert.equal(L.isRowTombstoned({ id: "SB-1", billId: "SB-1" }, "serviceEntries", tombstones), false);
  // A draft legitimately re-saved later (higher version) survives.
  const resaved = L.finalizeBillingStore({
    savedBillsList: [{ id: "SB-1", billId: "SB-1", status: "draft", billVersion: 3 }],
    billingTombstones: tombstones,
  });
  assert.equal(resaved.savedBillsList.length, 1);
});

check("deletedBillIds string list unions across PCs (never wiped)", () => {
  assert.deepEqual(
    L.mergeBillingArrays(["BILL-1"], ["BILL-2", "BILL-1"], "deletedBillIds").sort(),
    ["BILL-1", "BILL-2"],
  );
});

check("deletedBillIds still blocks a deleted bill everywhere", () => {
  const finalized = L.finalizeBillingStore({
    serviceEntries: oldEntries,
    performanceRecords: [{ id: "PERF-BILL-1", billId: "BILL-1" }],
    deletedBillIds: ["BILL-1"],
  });
  assert.equal(finalized.serviceEntries.length, 0);
  assert.equal(finalized.performanceRecords.length, 0);
});

check("tombstone merge keeps the strongest marker", () => {
  const merged = L.mergeBillingTombstones(
    [L.makeBillingTombstone("smart_akshaya_bills", "B1", { version: 2 })],
    [L.makeBillingTombstone("smart_akshaya_bills", "B1", { version: 5 })],
    [L.makeBillingTombstone("savedBillsList", "B1", {})],
  );
  assert.equal(merged.length, 2);
  assert.equal(merged.find((t) => t.scope === "smart_akshaya_bills").version, 5);
});

/* ---- 2. Dashboard punch late minutes ---- */
check("dashboard punch 10:30 IST = 30 late, like QR", () => {
  // Route math: IST minutes past opening (default 10:00).
  const punch = new Date("2027-01-01T05:00:00.000Z"); // 10:30 IST
  assert.equal(A.lateMinutes(A.istNowParts(punch).minutes, A.DEFAULT_OPENING_MINUTES), 30);
  assert.equal(A.istNowParts(punch).dateKey, "2027-01-01");
  const onTime = new Date("2027-01-01T04:15:00.000Z"); // 09:45 IST
  assert.equal(A.lateMinutes(A.istNowParts(onTime).minutes, A.DEFAULT_OPENING_MINUTES), 0);
});

check("old dashboard rows (stored 0) re-derive late; QR zero is trusted", () => {
  assert.equal(A.effectiveLateMinutes({
    late_minutes: 0, source: "dashboard", login_at: "2027-01-01T05:00:00.000Z",
  }), 30);
  assert.equal(A.effectiveLateMinutes({
    late_minutes: 0, source: "qr", login_at: "2027-01-01T04:45:00.000Z", // 10:15 IST, opening may differ
  }), 0);
  assert.equal(A.effectiveLateMinutes({
    late_minutes: 12, source: "dashboard", login_at: "2027-01-01T04:25:00.000Z",
  }), 12); // stored positive wins
  // Reporting (salary) agrees, incl. naive centre wall-clock timestamps.
  assert.equal(R.lateMinutesForLog({
    lateMinutes: 0, source: "dashboard", timestamp: "2027-01-01T05:00:00.000Z",
  }), 30);
  assert.equal(R.lateMinutesForLog({
    lateMinutes: 0, source: "qr", timestamp: "2027-01-01T04:45:00.000Z",
  }), 0);
  assert.equal(R.lateMinutesForLog({ lateMinutes: 0, timestamp: "2027-01-01T10:30:00" }), 30);
  assert.equal(R.lateMinutesForLog({ timestamp: "2027-01-01T09:55:00" }), 0);
});

check("salary late deduction uses dashboard punch minutes", () => {
  const logs = [{
    staffName: "DEMO ASHA", date: "2027-01-01",
    timestamp: "2027-01-01T05:00:00.000Z", lateMinutes: 0, source: "dashboard",
  }];
  const days = R.attendanceDays(logs, "2027-01-01", "2027-01-31", []);
  assert.equal(days[0].lateMinutes, 30);
  const b = R.salaryBreakdown({
    basicSalary: 15500, serviceCharge: 0, year: 2027, monthIndex: 0,
    lateMinutes: days[0].lateMinutes, leaveDays: 0,
  });
  assert.equal(b.autoLateDeduction, 30); // ₹1/minute
});

/* ---- 3. Overpayment cap ---- */
check("cash + gpay cannot exceed payable (incl. previous balance)", () => {
  assert.equal(L.paymentCapError(300, 200, 500), null); // exact
  assert.equal(L.paymentCapError(0, 0, 500), null); // full credit
  assert.equal(L.paymentCapError(400, 100, 500), null);
  const over = L.paymentCapError(400, 200, 500);
  assert.match(over, /more than the payable/);
  assert.match(over, /Extra ₹100\.00/);
  // Payable includes previous balance: bill 404 + previous 96 = 500.
  assert.equal(L.paymentCapError(500, 0, 404 + 96), null);
  assert.match(L.paymentCapError(501, 0, 404 + 96), /Extra ₹1\.00/);
  assert.match(L.paymentCapError(NaN, 0, 500), /not valid/);
});

/* ---- 4. Credit-settle attribution ---- */
check("credit settle: original staff keeps bill + bonus + date", () => {
  // Records as Service Entry now writes them on settle: staffName/date
  // stay the original (DEMO ASHA, December), settler only in settledBy.
  const perf = [{
    billId: "BILL-1", staffName: "DEMO ASHA", settledBy: "DEMO BIJU",
    date: "31/12/2026", timestamp: "2026-12-31T04:30:00.000Z",
    totalServices: 1, departmentFee: 300, serviceCharge: 200,
    cashAmount: 500, gpayUpiAmount: 0, totalAmount: 500, balance: 0,
    billVersion: 2,
  }];
  const totals = R.staffTotals(perf, "2026-12-01", "2026-12-31");
  const asha = totals.find((x) => x.staffName === "DEMO ASHA");
  const biju = totals.find((x) => x.staffName === "DEMO BIJU");
  assert.equal(asha.serviceCharge, 200);
  assert.equal(R.bonusFor(asha.serviceCharge), 10); // bonus stays with ASHA
  assert.equal(biju, undefined); // settler gets no bill/bonus
  // And it does not move into the settle month (January).
  const jan = R.staffTotals(perf, "2027-01-01", "2027-01-31");
  assert.equal(jan.length, 0);
});

/* ---- Source wiring (the page/route actually use the guards) ---- */
check("service-entry + attendance route wiring", () => {
  const page = readFileSync(join(root, "app/dashboard/service-entry/page.tsx"), "utf8");
  assert.match(page, /paymentCapError\(Number\(cash\), Number\(gpay\), totalAmount\)/);
  assert.match(page, /draft-completed/);
  assert.match(page, /credit-settled/);
  assert.match(page, /settledBy/);
  assert.match(page, /already completed\/updated on another computer/);
  assert.match(page, /"billingTombstones"/);
  const route = readFileSync(join(root, "app/api/attendance/route.ts"), "utf8");
  assert.match(route, /late_minutes: late/);
  assert.match(route, /login_status: late \? "late" : "on_time"/);
  assert.match(route, /opening_time/);
  for (const f of [
    "app/dashboard/billed-services/page.tsx",
    "app/dashboard/lib/pettyService.ts",
    "app/dashboard/customer-details/CustomerImportPanel.tsx",
  ]) {
    assert.match(readFileSync(join(root, f), "utf8"), /billingTombstones/, f);
    assert.match(readFileSync(join(root, f), "utf8"), /finalizeBillingStore/, f);
  }
});

console.log(`\n${passed} checks passed`);
