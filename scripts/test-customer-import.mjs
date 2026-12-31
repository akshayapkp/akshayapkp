/* Dummy-data tests for Customer Details bulk import logic.
   Run: node scripts/test-customer-import.mjs — fake customers only.
   Verifies header aliases (EN + Malayalam), the exact
   "Customer ID, Name, Mobile" shape, headerless files both orders,
   +91/0/spaces/scientific-notation mobiles, duplicates, same-mobile
   review flagging, existing-customer money preservation, Customer ID
   preservation/regeneration, money-column ignoring, and re-import
   idempotence. */
import assert from "node:assert";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";

const root = new URL("..", import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), "customer-import-test-"));
const src = readFileSync(join(root, "app/dashboard/customer-details/customerImport.ts"), "utf8");
const { outputText } = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
writeFileSync(join(out, "customerImport.js"), outputText);
const require = createRequire(import.meta.url);
const I = require(join(out, "customerImport.js"));

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

const cust = (over) => ({
  id: "CUST-X", name: "Dummy", mobile: "9000000001", email: "Not provided",
  address: "Not provided", remarks: "", totalPaid: 0, gpayPaid: 0, cashPaid: 0,
  balance: 0, visits: 0, lastVisit: "", recentServices: [], ...over,
});

/* ---- mobile normalization ---- */
check("normalizeMobile: plain / +91 / 91 / 0 / spaces / dashes", () => {
  assert.equal(I.normalizeMobile("9447906582"), "9447906582");
  assert.equal(I.normalizeMobile("+91 94479 06582"), "9447906582");
  assert.equal(I.normalizeMobile("919447906582"), "9447906582");
  assert.equal(I.normalizeMobile("09447906582"), "9447906582");
  assert.equal(I.normalizeMobile("94479-06582"), "9447906582");
  assert.equal(I.normalizeMobile("(94479) 06582"), "9447906582");
});
check("normalizeMobile: Excel numeric + scientific notation", () => {
  assert.equal(I.normalizeMobile(9447906582), "9447906582");
  assert.equal(I.normalizeMobile(9.447906582e9), "9447906582");
  assert.equal(I.normalizeMobile("9.447906582E+9"), "9447906582");
  assert.equal(I.normalizeMobile("9447906582.0"), "9447906582");
});
check("normalizeMobile: invalid rejected", () => {
  for (const bad of ["12345", "1234567890", "0494-123456", "", null, "abcdefghij", "944790658"]) {
    assert.equal(I.normalizeMobile(bad), "", String(bad));
  }
});

/* ---- exact real-file header shape, dummy rows ---- */
check("header 'Customer ID, Name, Mobile': ids preserved, all new", () => {
  const sheet = [
    ["Customer ID", "Name", "Mobile"],
    ["MPM250-001", "Dummy One", "9800000001"],
    ["MPM250-002", "Dummy Two", "9800000002"],
    ["MPM250-003", "Dummy Three", "9800000003"],
  ];
  const p = I.buildImportPreview(sheet, []);
  assert.equal(p.headerDetected, true);
  assert.equal(p.total, 3);
  assert.equal(p.newCount, 3);
  assert.equal(p.idsPreserved, 3);
  assert.equal(p.idsRegenerated, 0);
  assert.equal(p.rows[0].plannedId, "MPM250-001");
  const { customers, added } = I.applyImport([], p);
  assert.equal(added, 3);
  assert.equal(customers[0].id, "MPM250-001");
  assert.equal(customers[0].balance, 0);
  assert.equal(customers[0].visits, 0);
});

check("same-mobile-different-name flagged review, still added separate", () => {
  const sheet = [
    ["Customer ID", "Name", "Mobile"],
    ["D-1", "Short Name", "9800000010"],
    ["D-2", "Short Name Fuller", "9800000010"],
    ["D-3", "Other Person", "9800000011"],
    ["D-4", "Other Person", "9800000012"], // same name, different mobile
  ];
  const p = I.buildImportPreview(sheet, []);
  assert.equal(p.reviewCount, 1);
  assert.equal(p.rows[1].status, "review");
  assert.match(p.rows[1].reason, /Short Name/);
  assert.equal(p.rows[3].status, "new");
  assert.equal(p.rows[3].sameNameDifferentMobile, true);
  const { customers, added } = I.applyImport([], p);
  assert.equal(added, 4);
  assert.equal(customers.filter((c) => c.mobile === "9800000010").length, 2);
});

check("duplicate Customer ID in file -> regenerated deterministic id", () => {
  const sheet = [
    ["Customer ID", "Name", "Mobile"],
    ["DUP-1", "First Dummy", "9800000020"],
    ["DUP-1", "Second Dummy", "9800000021"],
  ];
  const p = I.buildImportPreview(sheet, []);
  assert.equal(p.idsPreserved, 0);
  assert.equal(p.idsRegenerated, 2);
  assert.notEqual(p.rows[0].plannedId, p.rows[1].plannedId);
  assert.match(p.rows[0].plannedId, /^CUST-9800000020-/);
});

check("file id colliding with different existing customer -> regenerated", () => {
  const existing = [cust({ id: "MPM250-001", name: "Existing Person", mobile: "9800000099" })];
  const sheet = [["Customer ID", "Name", "Mobile"], ["MPM250-001", "New Person", "9800000030"]];
  const p = I.buildImportPreview(sheet, existing);
  assert.equal(p.rows[0].idPreserved, false);
  assert.equal(p.idsRegenerated, 1);
});

/* ---- aliases + headerless ---- */
check("Malayalam + English alias headers", () => {
  const sheet = [
    ["പേര്", "മൊബൈൽ", "വിലാസം", "കുറിപ്പ്"],
    ["ഡമ്മി പേര്", "+91 98000 00040", "Pookiparamb", "note"],
    ["Whats App Dummy", "9800000041", "", ""],
  ];
  const p = I.buildImportPreview(sheet, []);
  assert.equal(p.newCount, 2);
  assert.equal(p.rows[0].mobile, "9800000040");
  assert.equal(p.rows[0].address, "Pookiparamb");
  const sheet2 = [["Customer Name", "WhatsApp Number"], ["Alias Dummy", "09800000042"]];
  const p2 = I.buildImportPreview(sheet2, []);
  assert.equal(p2.rows[0].mobile, "9800000042");
  assert.equal(p2.rows[0].status, "new");
});

check("headerless 2-column, both orders", () => {
  const a = I.buildImportPreview([["Headerless One", "9800000050"], ["Headerless Two", "9800000051"]], []);
  assert.equal(a.headerDetected, false);
  assert.equal(a.newCount, 2);
  const b = I.buildImportPreview([["9800000052", "Reversed One"], ["+91 9800000053", "Reversed Two"]], []);
  assert.equal(b.newCount, 2);
  assert.equal(b.rows[0].name, "Reversed One");
  assert.equal(b.rows[1].mobile, "9800000053");
});

check("title row above header is skipped", () => {
  const sheet = [["Customer List 2026"], ["Customer ID", "Name", "Mobile"], ["T-1", "Title Dummy", "9800000060"]];
  const p = I.buildImportPreview(sheet, []);
  assert.equal(p.total, 1);
  assert.equal(p.rows[0].rowNumber, 3);
  assert.equal(p.rows[0].status, "new");
});

/* ---- invalid / duplicate rows ---- */
check("invalid rows listed with reason, never imported", () => {
  const sheet = [
    ["Name", "Mobile"],
    ["", "9800000070"],
    ["No Mobile Dummy", ""],
    ["Bad Mobile Dummy", "12345"],
    ["Good Dummy", "9800000071"],
  ];
  const p = I.buildImportPreview(sheet, []);
  assert.equal(p.invalidCount, 3);
  assert.equal(p.newCount, 1);
  assert.ok(p.rows.slice(0, 3).every((r) => r.reason.length > 0));
  const { added } = I.applyImport([], p);
  assert.equal(added, 1);
  const csv = I.attentionRowsCsv(p);
  assert.match(csv, /Bad Mobile Dummy/);
  assert.doesNotMatch(csv, /Good Dummy/);
});

check("exact duplicate inside file skipped once", () => {
  const sheet = [["Name", "Mobile"], ["Dup Dummy", "9800000080"], ["dup dummy", "+91 9800000080"]];
  const p = I.buildImportPreview(sheet, []);
  assert.equal(p.duplicateCount, 1);
  assert.equal(p.newCount, 1);
});

/* ---- existing customer protection ---- */
check("existing customer: money/visits preserved exactly, blank profile filled", () => {
  const existing = [cust({
    id: "CUST-OLD-1", name: "Balance Dummy", mobile: "9800000090",
    email: "keep@example.com", address: "Not provided", remarks: "old note",
    totalPaid: 1250.5, gpayPaid: 1000, cashPaid: 250.5, balance: 300,
    visits: 4, lastVisit: "2026-12-20",
    recentServices: [{ date: "2026-12-20", label: "PAN", amount: 350 }],
  })];
  const sheet = [
    ["Customer ID", "Name", "Mobile", "Email", "Address", "Remarks", "Balance"],
    ["NEW-ID-9", "Balance Dummy", "9800000090", "other@example.com", "New Address", "new note", "9999"],
  ];
  const p = I.buildImportPreview(sheet, existing);
  assert.equal(p.existingCount, 1);
  assert.deepEqual(p.moneyColumnsIgnored, ["Balance"]);
  const { customers, added, profileFilled } = I.applyImport(existing, p);
  assert.equal(added, 0);
  assert.equal(profileFilled, 1);
  const c = customers[0];
  assert.equal(c.id, "CUST-OLD-1"); // file id does NOT replace existing id
  assert.equal(c.totalPaid, 1250.5);
  assert.equal(c.gpayPaid, 1000);
  assert.equal(c.cashPaid, 250.5);
  assert.equal(c.balance, 300); // file's 9999 ignored
  assert.equal(c.visits, 4);
  assert.equal(c.lastVisit, "2026-12-20");
  assert.equal(c.recentServices.length, 1);
  assert.equal(c.email, "keep@example.com"); // non-blank not overwritten
  assert.equal(c.address, "New Address"); // blank filled
  assert.equal(c.remarks, "old note");
  // input not mutated
  assert.equal(existing[0].address, "Not provided");
});

check("re-import of same file is idempotent (no growth, same ids)", () => {
  const sheet = [
    ["Customer ID", "Name", "Mobile"],
    ["R-1", "Repeat One", "9800000100"],
    ["", "Repeat Two", "9800000101"],
  ];
  const first = I.applyImport([], I.buildImportPreview(sheet, []));
  const p2 = I.buildImportPreview(sheet, first.customers);
  assert.equal(p2.existingCount, 2);
  assert.equal(p2.newCount, 0);
  const second = I.applyImport(first.customers, p2);
  assert.equal(second.added, 0);
  assert.equal(second.customers.length, 2);
  assert.deepEqual(second.customers.map((c) => c.id), first.customers.map((c) => c.id));
  // deterministic id stable across computers
  assert.equal(
    I.deterministicCustomerId("Repeat Two", "9800000101"),
    first.customers[1].id,
  );
});

check("dedupeCustomers: same customer different ids keeps richer totals", () => {
  const poor = cust({ id: "CUST-9800000110-ABC", name: "Merge Dummy", mobile: "9800000110" });
  const rich = cust({
    id: "MPM250-777", name: "Merge Dummy", mobile: "+91 9800000110",
    totalPaid: 500, balance: 100, visits: 2, email: "rich@example.com",
  });
  const merged = I.dedupeCustomers([[poor], [rich]]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, "MPM250-777");
  assert.equal(merged[0].totalPaid, 500);
  assert.equal(merged[0].balance, 100);
  assert.equal(merged[0].visits, 2);
});

check("Service Entry search shape: 4-digit mobile + 3-letter name match", () => {
  const sheet = [["Customer ID", "Name", "Mobile"], ["S-1", "Searchable Dummy", "9800012345"]];
  const { customers } = I.applyImport([], I.buildImportPreview(sheet, []));
  // Mirrors service-entry filters: mobile >=4 chars includes; name >=3 includes.
  assert.ok(customers.filter((c) => c.mobile.includes("1234")).length === 1);
  assert.ok(customers.filter((c) => c.name.toLowerCase().includes("sea")).length === 1);
  assert.equal(customers[0].mobile.length, 10);
});

console.log(`\n${passed} customer-import checks passed`);
