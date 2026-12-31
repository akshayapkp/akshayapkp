/* Dummy-data tests for Customer Details export logic.
   Run: node scripts/test-customer-export.mjs — fake customers only.
   Verifies columns, dedupe (same mobile+name once, richer kept),
   Malayalam names, balance/totalPaid passthrough, full mobile digits
   as text cells in the generated .xlsx (parsed back), empty list,
   and the dated IST filename. */
import assert from "node:assert";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";
import * as XLSX from "xlsx";

const root = new URL("..", import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), "customer-export-test-"));
const src = readFileSync(join(root, "app/dashboard/customer-details/customerExport.ts"), "utf8");
const { outputText } = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
writeFileSync(join(out, "customerExport.js"), outputText);
const require = createRequire(import.meta.url);
const E = require(join(out, "customerExport.js"));

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

const dummy = [
  { id: "CUST-1", name: "Dummy One", mobile: "9000000001", totalPaid: 1250, balance: 300, visits: 4 },
  // duplicate mobile+name, poorer record — must collapse to one row
  { id: "CUST-DUP", name: "dummy one", mobile: "9000000001", totalPaid: 0, balance: 0, visits: 0 },
  { id: "CUST-2", name: "ഡമ്മി കസ്റ്റമർ", mobile: "9000000002", totalPaid: 500.5, balance: 0, visits: 1 },
  // same mobile, different name — separate customer, kept
  { id: "CUST-3", name: "Dummy Three", mobile: "9000000001", totalPaid: 10, balance: 25, visits: 1 },
  { id: "", name: "No Id Dummy", mobile: "9000000004", totalPaid: 0, balance: 0, visits: 0 },
  { id: "CUST-W", name: "Walk-in", mobile: "9000000005", totalPaid: 99, balance: 99, visits: 9 },
  { id: "CUST-B", name: "", mobile: "9000000006", totalPaid: 1, balance: 1, visits: 1 },
];

check("headers are Customer ID, Name, Mobile, Total Paid, Balance", () => {
  assert.deepEqual([...E.CUSTOMER_EXPORT_HEADERS],
    ["Customer ID", "Name", "Mobile", "Total Paid", "Balance"]);
});

check("rows: deduped, walk-in/blank skipped, sorted, money kept", () => {
  const rows = E.buildCustomerExportRows(dummy);
  assert.equal(rows.length, 4);
  const byMobileName = Object.fromEntries(rows.map((r) => [`${r[2]}|${r[1]}`, r]));
  assert.deepEqual(byMobileName["9000000001|Dummy One"],
    ["CUST-1", "Dummy One", "9000000001", 1250, 300]);
  assert.deepEqual(byMobileName["9000000002|ഡമ്മി കസ്റ്റമർ"],
    ["CUST-2", "ഡമ്മി കസ്റ്റമർ", "9000000002", 500.5, 0]);
  assert.deepEqual(byMobileName["9000000001|Dummy Three"],
    ["CUST-3", "Dummy Three", "9000000001", 10, 25]);
  assert.deepEqual(byMobileName["9000000004|No Id Dummy"],
    ["CUST-9000000004", "No Id Dummy", "9000000004", 0, 0]);
});

check("empty / junk list gives no rows", () => {
  assert.deepEqual(E.buildCustomerExportRows([]), []);
  assert.deepEqual(E.buildCustomerExportRows(null), []);
  assert.deepEqual(E.buildCustomerExportRows([{}, { name: "x" }]), []);
});

check("filename is dated in IST", () => {
  // 2026-12-31T20:00Z is already 2027-01-01 in IST.
  assert.equal(E.customerExportFilename(new Date("2026-12-31T20:00:00Z")),
    "customers-2027-01-01.xlsx");
  assert.equal(E.customerExportFilename(new Date("2026-12-31T05:00:00Z")),
    "customers-2026-12-31.xlsx");
});

check("generated .xlsx parses back: full mobile digits as text, Malayalam intact", () => {
  const rows = E.buildCustomerExportRows(dummy);
  const ws = XLSX.utils.aoa_to_sheet([[...E.CUSTOMER_EXPORT_HEADERS], ...rows]);
  for (let r = 1; r <= rows.length; r++) {
    for (const col of ["A", "C"]) {
      const cell = ws[`${col}${r + 1}`];
      if (cell) { cell.t = "s"; cell.z = "@"; }
    }
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Customers");
  const file = join(out, "customers-test.xlsx");
  XLSX.writeFile(wb, file);
  const back = XLSX.read(readFileSync(file), { type: "buffer" });
  const sheet = back.Sheets[back.SheetNames[0]];
  const parsed = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true });
  assert.deepEqual(parsed[0], ["Customer ID", "Name", "Mobile", "Total Paid", "Balance"]);
  assert.equal(parsed.length, 5);
  for (const row of parsed.slice(1)) {
    assert.equal(typeof row[2], "string", "mobile must stay text");
    assert.match(row[2], /^\d{10}$/, "full 10 digits, no scientific notation");
  }
  assert.ok(parsed.some((r) => r[1] === "ഡമ്മി കസ്റ്റമർ"));
  assert.ok(parsed.some((r) => r[1] === "Dummy One" && r[3] === 1250 && r[4] === 300));
});

console.log(`\n${passed}/${passed} customer-export tests passed`);
