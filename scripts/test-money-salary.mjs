/* Dummy-data money/bonus/salary tally tests (full audit Area 1, 2026-12-30).
   Run: node scripts/test-money-salary.mjs — fake staff/figures only.
   Transpiles the real reporting/billingLedger/invoiceLogic math (no copy)
   and checks exact expected numbers end to end:
   entry items -> bill totals -> shares -> wallet -> credit -> staff totals
   -> bonus (5% of total service charge, petty included) -> salary slip
   breakdown (late ₹1/min, 1 free leave, per-day = basic/days-in-month). */
import assert from "node:assert";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";
import { buildReportReply, parseReportQuestion } from "../lib/staff-assistant/report.ts";

const root = new URL("..", import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), "money-test-"));
const files = [
  "app/dashboard/staff-performance/reporting.ts",
  "app/dashboard/staff-performance/utils.ts",
  "app/dashboard/staff-performance/types.ts",
  "app/dashboard/lib/billingLedger.ts",
  "app/dashboard/billed-services/invoiceLogic.ts",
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
const R = require(join(out, "app/dashboard/staff-performance/reporting.js"));
const L = require(join(out, "app/dashboard/lib/billingLedger.js"));
const I = require(join(out, "app/dashboard/billed-services/invoiceLogic.js"));

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const r2 = (n) => Math.round(n * 100) / 100;

/* ---- Bonus: 5% of TOTAL service charge, petty included ---- */
check("bonus is 5% of total service charge, not above basic", () => {
  assert.equal(R.bonusFor(30000), 1500);
  assert.equal(R.bonusFor(8000), 400); // below basic still earns bonus
  assert.equal(R.bonusFor(0), 0);
  assert.deepEqual(R.salaryFor(10250, 10000), { basic: 10000, bonus: 512.5, final: 10512.5 });
});

const perf = [
  { billId: "b1", staffName: "DEMO ASHA", date: "2026-12-10", totalServices: 4, departmentFee: 214, serviceCharge: 10000, cashAmount: 10214, gpayUpiAmount: 0, totalAmount: 10214 },
  // Petty bill: whole amount is service charge (pettyService.ts shape)
  { billId: "PETTY-1", staffName: "DEMO ASHA", date: "2026-12-10", totalServices: 1, departmentFee: 0, serviceCharge: 250, cashAmount: 250, gpayUpiAmount: 0, totalAmount: 250, petty: true, source: "Petty Service" },
  { billId: "b2", staffName: "DEMO BIJU", date: "2026-12-11", totalServices: 2, departmentFee: 60, serviceCharge: 4750, cashAmount: 0, gpayUpiAmount: 4810, totalAmount: 4810 },
  { billId: "b2", staffName: "DEMO BIJU", date: "2026-12-11", totalServices: 2, departmentFee: 60, serviceCharge: 4750, cashAmount: 0, gpayUpiAmount: 4810, totalAmount: 4810 }, // duplicate sync row
];
check("staff totals + bonus tally incl. petty, duplicate deduped", () => {
  const totals = R.staffTotals(perf, "2026-12-01", "2026-12-31");
  const asha = totals.find((x) => x.staffName === "DEMO ASHA");
  const biju = totals.find((x) => x.staffName === "DEMO BIJU");
  assert.equal(asha.serviceCharge, 10250); // 10000 + petty 250
  assert.equal(asha.services, 5);
  assert.equal(biju.serviceCharge, 4750);
  const totalCharge = totals.reduce((s, x) => s + x.serviceCharge, 0);
  const totalBonus = totals.reduce((s, x) => s + R.bonusFor(x.serviceCharge), 0);
  assert.equal(totalCharge, 15000);
  assert.equal(totalBonus, 750); // exactly 5% of total
  assert.equal(R.bonusFor(asha.serviceCharge), 512.5);
});

/* ---- Salary breakdown: late / leave / month lengths ---- */
check("days in month 28/29/30/31", () => {
  assert.equal(R.daysInMonth(2026, 1), 28);
  assert.equal(R.daysInMonth(2024, 1), 29); // leap
  assert.equal(R.daysInMonth(2026, 3), 30);
  assert.equal(R.daysInMonth(2026, 0), 31);
});
check("Feb 28: 1 free leave, extra leaves at basic/28", () => {
  const b = R.salaryBreakdown({ basicSalary: 14000, serviceCharge: 10000, year: 2026, monthIndex: 1, lateMinutes: 37, leaveDays: 3 });
  assert.equal(b.bonus, 500);
  assert.equal(b.perDaySalary, 500);
  assert.equal(b.extraLeaves, 2);
  assert.equal(b.autoLeaveDeduction, 1000);
  assert.equal(b.autoLateDeduction, 37); // ₹1/minute
  assert.equal(b.totalPayable, 14000 + 500 - 37 - 1000);
});
check("leap Feb 29: per-day = basic/29", () => {
  const b = R.salaryBreakdown({ basicSalary: 14500, serviceCharge: 0, year: 2024, monthIndex: 1, leaveDays: 2 });
  assert.equal(b.daysInMonth, 29);
  assert.equal(b.perDaySalary, 500);
  assert.equal(b.autoLeaveDeduction, 500);
  assert.equal(b.totalPayable, 14000);
});
check("31-day month + 1-free-leave boundary", () => {
  const one = R.salaryBreakdown({ basicSalary: 15500, serviceCharge: 2000, year: 2026, monthIndex: 0, leaveDays: 1 });
  assert.equal(one.autoLeaveDeduction, 0); // first leave free
  assert.equal(one.totalPayable, 15500 + 100);
  const four = R.salaryBreakdown({ basicSalary: 15500, serviceCharge: 2000, year: 2026, monthIndex: 0, leaveDays: 4 });
  assert.equal(four.perDaySalary, 500);
  assert.equal(four.autoLeaveDeduction, 1500); // 3 extra x 500
  const zero = R.salaryBreakdown({ basicSalary: 15500, serviceCharge: 0, year: 2026, monthIndex: 0, leaveDays: 0, lateMinutes: 0 });
  assert.equal(zero.totalPayable, 15500);
});
check("deduction toggles off + editable override amounts", () => {
  const base = { basicSalary: 14000, serviceCharge: 10000, year: 2026, monthIndex: 1, lateMinutes: 37, leaveDays: 3 };
  const off = R.salaryBreakdown({ ...base, applyLateDeduction: false, applyLeaveDeduction: false });
  assert.equal(off.lateDeduction, 0);
  assert.equal(off.leaveDeduction, 0);
  assert.equal(off.totalPayable, 14500);
  const edited = R.salaryBreakdown({ ...base, lateDeductionOverride: 10, leaveDeductionOverride: 250.5 });
  assert.equal(edited.lateDeduction, 10);
  assert.equal(edited.leaveDeduction, 250.5);
  assert.equal(edited.totalPayable, 14500 - 260.5);
  const clamped = R.salaryBreakdown({ ...base, lateDeductionOverride: -50 });
  assert.equal(clamped.lateDeduction, 0); // never negative
});

/* ---- Attendance inputs for salary ---- */
check("stored lateMinutes wins; dashboard zero re-derives after 10:00", () => {
  // Old dashboard punches stored 0 whatever the time (2027-01-01 fix):
  // a non-QR zero is re-derived; a QR zero is trusted as recorded.
  assert.equal(R.lateMinutesForLog({ lateMinutes: 0, timestamp: "2026-12-02T10:30:00" }), 30);
  assert.equal(R.lateMinutesForLog({ lateMinutes: 0, source: "qr", timestamp: "2026-12-02T10:30:00" }), 0);
  assert.equal(R.lateMinutesForLog({ lateMinutes: 12, timestamp: "2026-12-02T09:55:00" }), 12);
  assert.equal(R.lateMinutesForLog({ timestamp: "2026-12-02T10:12:00" }), 12);
  assert.equal(R.lateMinutesForLog({ loginTime: "10:05 AM" }), 5);
});
check("salary attendance: leave = absent working days, Sundays excluded", () => {
  // Dec 2026: Sundays 6,13,20,27 -> 27 working days. Present all but 2.
  const logs = [];
  for (let d = 1; d <= 31; d++) {
    const date = new Date(2026, 11, d);
    if (date.getDay() === 0) continue;
    if (d === 3 || d === 4) continue; // 2 leave days
    logs.push({
      staffName: "DEMO ASHA",
      date: `2026-12-${String(d).padStart(2, "0")}`,
      timestamp: `2026-12-${String(d).padStart(2, "0")}T09:55:00`,
      lateMinutes: d === 2 ? 12 : d === 5 ? 25 : 0,
    });
  }
  logs.push({ staffName: "DEMO ASHA", date: "2026-12-06", timestamp: "2026-12-06T09:50:00", lateMinutes: 0 }); // Sunday
  const att = R.salaryAttendanceFor(logs, "DEMO ASHA", 2026, 11, [], new Date(2026, 11, 31));
  assert.equal(att.workingDays, 27);
  assert.equal(att.presentWorkingDays, 25);
  assert.equal(att.leaveDays, 2);
  assert.equal(att.lateMinutes, 37);
  const b = R.salaryBreakdown({ basicSalary: 15500, serviceCharge: 10250, year: 2026, monthIndex: 11, lateMinutes: att.lateMinutes, leaveDays: att.leaveDays });
  assert.equal(b.bonus, 512.5);
  assert.equal(b.lateDeduction, 37);
  assert.equal(b.leaveDeduction, 500); // 1 extra x 15500/31
  assert.equal(b.totalPayable, 15500 + 512.5 - 37 - 500);
});

/* ---- Bill money end to end (dummy) ---- */
check("bill tally: items + previous balance = gross; shares/wallet/credit exact", () => {
  const items = [
    { name: "PAN Card Application", wallet: "BANK", walletChg: 107, srvChg: 50, qty: 2 },
    { name: "Photostat", wallet: "Select Wallet", walletChg: 0, srvChg: 30, qty: 3 },
  ];
  const dept = items.reduce((s, i) => s + i.walletChg * i.qty, 0); // 214
  const svc = items.reduce((s, i) => s + i.srvChg * i.qty, 0); // 190
  const billTotal = dept + svc; // 404
  const previousBalance = 96;
  const gross = billTotal + previousBalance; // 500
  const cash = 300, gpay = 100, balance = gross - cash - gpay; // 100 credit
  assert.equal(dept, 214); assert.equal(svc, 190); assert.equal(gross, 500); assert.equal(balance, 100);

  const itemTotals = items.map((i) => (i.walletChg + i.srvChg) * i.qty); // [314, 90]
  const cashShares = L.allocateShares(cash, itemTotals);
  const gpayShares = L.allocateShares(gpay, itemTotals);
  const pendingShares = L.allocateShares(balance, itemTotals);
  assert.equal(r2(cashShares.reduce((a, b) => a + b, 0)), 300);
  assert.equal(r2(gpayShares.reduce((a, b) => a + b, 0)), 100);
  assert.equal(r2(pendingShares.reduce((a, b) => a + b, 0)), 100);

  // Wallet: dept fee OUT of BANK, cash IN to Cash, gpay IN to BANK; reversal nets zero.
  const wallets = ["Cash", "BANK", "Edistrict"];
  const apply = L.walletEffectsForBill(items, cash, gpay, wallets, 1);
  const net = {};
  for (const e of [...apply, ...L.walletEffectsForBill(items, cash, gpay, wallets, -1)])
    net[e.walletName] = r2((net[e.walletName] || 0) + e.delta);
  assert.deepEqual(net, { BANK: 0, Cash: 0 });
  const bankNet = apply.filter((e) => e.walletName === "BANK").reduce((s, e) => s + e.delta, 0);
  assert.equal(bankNet, -214 + 100);

  // Billed Services invoice totals from the same items
  const entries = items.map((i) => ({
    serviceName: i.name, walletChg: i.walletChg, srvChg: i.srvChg, quantity: i.qty,
    totalAmount: (i.walletChg + i.srvChg) * i.qty,
  }));
  const totals = I.billTotals({ totalAmount: gross, originalData: entries });
  assert.equal(totals.deptFee, 214);
  assert.equal(totals.serviceCharge, 190);
  assert.equal(totals.reconciliationDifference, 96); // = previous balance, shown on print

  // Credit ledger + staff performance agree
  const credit = R.creditOutstanding(
    [{ billId: "x1", staffName: "DEMO ASHA", date: "2026-12-10", owedAmount: balance }],
    "2026-12-01", "2026-12-31"
  );
  assert.equal(credit.periodAmount, 100);
  const summary = I.summarizeBills([{ totalAmount: gross, receivedAmount: cash + gpay, pendingAmount: balance, originalData: entries }]);
  assert.equal(summary.totalAmount, 500);
  assert.equal(summary.collected, 400);
  assert.equal(summary.due, 100);
  assert.equal(summary.serviceCharge, 190);
  assert.equal(R.bonusFor(summary.serviceCharge), 9.5);
});
check("allocateShares exact paise + zero-total items keep the amount", () => {
  const shares = L.allocateShares(100, [1, 1, 1]);
  assert.equal(r2(shares.reduce((a, b) => a + b, 0)), 100);
  assert.deepEqual(L.allocateShares(96, [0, 0]), [96, 0]);
});
check("bill print: full centre name, correct numbers, previous balance row", () => {
  const html = I.buildBillPrintHtml({
    displayBillNumber: "AKS-1226-00001", dateTime: "10/12/2026", customerName: "Dummy",
    customerPhone: "9000000000", staffName: "DEMO ASHA", totalAmount: 500,
    receivedAmount: 400, cashReceived: 300, gpayAmount: 100, pendingAmount: 100,
    previousBalance: 96,
    originalData: [{ serviceName: "PAN", walletChg: 107, srvChg: 50, quantity: 2, totalAmount: 314 }],
  }, "DEMO ASHA");
  assert.ok(html.includes("AKSHAYA"));
  assert.ok(html.includes("POOKIPARAMB"));
  assert.ok(!html.includes("POOKIPARAMBA"));
  assert.ok(html.includes("9447906582"));
  assert.ok(html.includes("9037296582"));
  assert.ok(!html.includes("9037298582"));
  assert.ok(html.includes("Previous Balance"));
  assert.ok(html.includes("₹500.00"));
});

/* ---- Chatbot bonus scoping (admin all / staff own) ---- */
check("chatbot bonus: staff own only, admin all, other staff refused", () => {
  const data = {
    performanceRecords: perf, serviceEntries: [], creditBills: [], attendance: [],
  };
  const asha = { username: "DEMO ASHA", role: "staff", canViewAllCredits: false };
  const admin = { username: "Admin User", role: "admin", canViewAllCredits: true };
  const ask = (actor, q) => buildReportReply(actor, parseReportQuestion(q, "2026-12-31"), q, data);
  const own = ask(asha, "ee masam ente bonus ethra?");
  assert.match(own.text, /₹512\.50/);
  assert.doesNotMatch(own.text, /750/);
  const all = ask(admin, "ee masam bonus ethra?");
  assert.match(all.text, /₹750/);
  assert.match(all.text, /DEMO ASHA: ₹512\.50/);
  assert.match(all.text, /DEMO BIJU: ₹237\.50/);
  const refused = ask(asha, "DEMO BIJU bonus ethra?");
  assert.equal(refused.refused, true);
});

console.log(`\n${passed} checks passed`);
