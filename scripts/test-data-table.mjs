/* Dummy-data tests for the shared advanced data table logic.
   Run: node scripts/test-data-table.mjs — fake bills only.
   Verifies sort/group/chips/pagination and exact money tally:
   dept+charge=total, collection+balance=total, group subtotals sum to
   the grand total, filtered totals match the filtered rows. */
import assert from "node:assert";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";

const root = new URL("..", import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), "datatable-test-"));
const src = readFileSync(join(root, "lib/data-table.ts"), "utf8");
const { outputText } = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
writeFileSync(join(out, "data-table.js"), outputText);
const require = createRequire(import.meta.url);
const D = require(join(out, "data-table.js"));

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

// 24 dummy bills shaped like the approved demo.
const staff = ["DEMO A", "DEMO B", "DEMO C", "DEMO D"];
const cats = ["Revenue", "PAN", "Aadhaar", "PSC"];
const bills = Array.from({ length: 24 }, (_, i) => {
  const deptFee = (i * 37) % 500;
  const serviceCharge = 40 + (i % 5) * 20;
  const total = deptFee + serviceCharge;
  const status = i % 8 === 3 ? "Pending" : i % 8 === 6 ? "Credit" : "Paid";
  const balance = status === "Paid" ? 0 : Math.round(total / 2);
  return {
    id: i + 1, staff: staff[i % 4], category: cats[i % 4], status,
    deptFee, serviceCharge, total, balance, collected: total - balance,
    date: `2026-12-${String(1 + (i % 28)).padStart(2, "0")}`,
  };
});

check("dept + charge = total for every row and grand total", () => {
  for (const b of bills) assert.equal(b.deptFee + b.serviceCharge, b.total);
  const dept = D.columnTotal(bills, (b) => b.deptFee);
  const charge = D.columnTotal(bills, (b) => b.serviceCharge);
  assert.equal(dept + charge, D.columnTotal(bills, (b) => b.total));
});

check("collection + balance = total", () => {
  assert.equal(
    D.columnTotal(bills, (b) => b.collected) + D.columnTotal(bills, (b) => b.balance),
    D.columnTotal(bills, (b) => b.total),
  );
});

check("group by staff: subtotals sum to grand total", () => {
  const groups = D.groupRows(bills, (b) => b.staff);
  assert.equal(groups.length, 4);
  const sum = groups.reduce((s, g) => s + D.columnTotal(g.rows, (b) => b.total), 0);
  assert.equal(sum, D.columnTotal(bills, (b) => b.total));
  assert.equal(groups.reduce((s, g) => s + g.rows.length, 0), 24);
});

check("group by category/status/date all partition the rows", () => {
  for (const key of ["category", "status", "date"]) {
    const groups = D.groupRows(bills, (b) => b[key]);
    assert.equal(groups.reduce((s, g) => s + g.rows.length, 0), 24, key);
  }
});

check("filtered (Pending) totals match only filtered rows", () => {
  const pending = bills.filter((b) => b.status === "Pending");
  assert.equal(pending.length, 3);
  const balance = D.columnTotal(pending, (b) => b.balance);
  assert.equal(balance, pending.reduce((s, b) => s + b.balance, 0));
  assert.ok(balance > 0 && balance < D.columnTotal(bills, (b) => b.balance));
});

check("chip counts sum to row count", () => {
  const chips = D.chipCounts(bills, (b) => b.status);
  assert.equal(chips.reduce((s, c) => s + c.count, 0), 24);
  assert.equal(chips.find((c) => c.value === "Paid").count, 18);
});

check("sort numeric desc + text asc, stable, original untouched", () => {
  const desc = D.sortRows(bills, { key: "total", direction: "desc" }, (b, k) => b[k]);
  for (let i = 1; i < desc.length; i++) assert.ok(desc[i - 1].total >= desc[i].total);
  const asc = D.sortRows(bills, { key: "staff", direction: "asc" }, (b, k) => b[k]);
  assert.equal(asc[0].staff, "DEMO A");
  assert.equal(bills[0].id, 1);
});

check("pagination slices display only; totals still over filtered set", () => {
  const slice = D.paginateRows(bills, 2, 10);
  assert.equal(slice.pageItems.length, 10);
  assert.equal(slice.from, 11); assert.equal(slice.to, 20);
  assert.equal(slice.pageCount, 3);
  assert.equal(D.paginateRows(bills, 99, 10).page, 3);
  assert.equal(D.columnTotal(bills, (b) => b.total) > D.columnTotal(slice.pageItems, (b) => b.total), true);
});

check("paise-exact totals (no float drift)", () => {
  const rows = [{ v: 0.1 }, { v: 0.2 }, { v: 10.005 * 0 + 0.3 }];
  assert.equal(D.columnTotal(rows, (r) => r.v), 0.6);
  assert.equal(D.columnTotal([{ v: NaN }, { v: 5 }], (r) => r.v), 5);
});

check("grouped header bands merge contiguous groups", () => {
  const bands = D.headerBands([
    { key: "a", group: "Bill" }, { key: "b", group: "Bill" },
    { key: "c", group: "Amounts" }, { key: "d" },
  ]);
  assert.deepEqual(bands, [
    { label: "Bill", span: 2 }, { label: "Amounts", span: 1 }, { label: "", span: 1 },
  ]);
});

console.log(`\n${passed}/10 data-table checks passed`);
