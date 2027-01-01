/* Dummy-data tests for Quick per-login options (Irfan, 2026-12-31).
   Run: node scripts/test-quick-services.mjs
   - Per-login isolation: staff A renames Print -> "Colour Print" ₹25
     and adds an option; staff B and admin still see defaults; A's
     list persists in A's own preference row only (mock store stands
     in for akshaya_shared_records, identity = dummy session username,
     exactly as /api/user-preferences derives it).
   - Validation: name required, amount > 0 within cap, no duplicate
     names, at least 1 and at most 12 options.
   - Money: a custom-named Quick entry records like any petty bill
     (serviceEntries + performanceRecords + wallet), whole amount =
     service charge under the logged-in staff. Dummy data only. */
import assert from "node:assert";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";
import {
  DEFAULT_QUICK_OPTIONS,
  defaultQuickServices,
  sanitizeQuickServices,
  validateQuickDraft,
} from "../lib/quick-services.ts";
import {
  canWriteScope,
  prefsFromPayload,
  recordIdForUsername,
  resolvePreference,
  sanitizePreference,
} from "../lib/user-preferences.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

/* Mock shared-records store: record_id -> payload { prefs } */
const rows = new Map();
function writePref(session, key, value, scope = "own") {
  if (!canWriteScope(session.role, key, scope)) return { ok: false, status: 403 };
  const clean = value === null ? null : sanitizePreference(key, value);
  if (value !== null && clean === null) return { ok: false, status: 400 };
  const recordId = recordIdForUsername(session.username);
  const next = { ...prefsFromPayload(rows.get(recordId) ?? null) };
  if (clean === null) delete next[key]; else next[key] = clean;
  rows.set(recordId, { prefs: next });
  return { ok: true };
}
function effectiveQuick(session) {
  const own = prefsFromPayload(rows.get(recordIdForUsername(session.username)) ?? null);
  // quickServices is personal-only: resolvePreference never reads common.
  return sanitizeQuickServices(resolvePreference("quickServices", own, {}))
    ?? defaultQuickServices();
}

const staffA = { username: "DummyA", role: "staff" };
const staffB = { username: "DummyB", role: "staff" };
const admin = { username: "DummyAdmin", role: "admin" };

check("defaults for a login with no customization", () => {
  const q = effectiveQuick(staffA);
  assert.deepEqual(q.options, DEFAULT_QUICK_OPTIONS);
  assert.deepEqual(q.chips, [5, 10, 20, 50]);
});

check("staff A renames Print, adds an option, edits chips — own login only", () => {
  const mine = {
    options: [
      { name: "Photostat", amount: 5 },
      { name: "Colour Print", amount: 25 },
      { name: "Lamination", amount: 60 },
      { name: "PVC", amount: 100 },
      { name: "Spiral Binding", amount: 80 },
    ],
    chips: [5, 25, 50, 100],
  };
  assert.equal(writePref(staffA, "quickServices", mine).ok, true);
  assert.deepEqual(effectiveQuick(staffA), mine); // persists for A
  assert.deepEqual(effectiveQuick(staffB).options, DEFAULT_QUICK_OPTIONS); // B untouched
  assert.deepEqual(effectiveQuick(admin).options, DEFAULT_QUICK_OPTIONS); // admin untouched
  assert.deepEqual(effectiveQuick(staffB).chips, [5, 10, 20, 50]);
});

check("admin edit changes only admin's own Quick; common write refused", () => {
  assert.equal(canWriteScope("admin", "quickServices", "common"), false);
  assert.equal(writePref(admin, "quickServices", {
    options: [{ name: "Photostat", amount: 6 }], chips: [6, 10, 20, 50],
  }, "common").ok, false);
  assert.equal(writePref(admin, "quickServices", {
    options: [{ name: "Photostat", amount: 6 }], chips: [6, 10, 20, 50],
  }).ok, true);
  assert.equal(effectiveQuick(admin).options[0].amount, 6);
  assert.equal(effectiveQuick(staffA).options[1].name, "Colour Print"); // A unchanged
  assert.deepEqual(effectiveQuick(staffB).options, DEFAULT_QUICK_OPTIONS);
});

check("removing options down to one is fine; zero is refused", () => {
  assert.equal(writePref(staffB, "quickServices", {
    options: [{ name: "Print", amount: 10 }], chips: [5, 10, 20, 50],
  }).ok, true);
  assert.equal(effectiveQuick(staffB).options.length, 1);
  assert.equal(sanitizeQuickServices({ options: [], chips: [5, 10, 20, 50] }), null);
});

check("validation: duplicate names, bad amounts, too many", () => {
  assert.equal(sanitizeQuickServices({ options: [
    { name: "Print", amount: 10 }, { name: "print", amount: 20 }] }), null);
  assert.equal(sanitizeQuickServices({ options: [{ name: "  ", amount: 10 }] }), null);
  assert.equal(sanitizeQuickServices({ options: [{ name: "X", amount: 0 }] }), null);
  assert.equal(sanitizeQuickServices({ options: [{ name: "X", amount: 10001 }] }), null);
  assert.equal(sanitizeQuickServices({ options:
    Array.from({ length: 13 }, (_, i) => ({ name: `S${i}`, amount: 5 })) }), null);
  assert.match(validateQuickDraft([{ name: "", amount: "10" }]).error, /name/);
  assert.match(validateQuickDraft([{ name: "X", amount: "" }]).error, /amount/);
  assert.match(validateQuickDraft([
    { name: "Print", amount: "10" }, { name: "PRINT", amount: "5" }]).error, /repeated/);
  assert.match(validateQuickDraft([]).error, /at least one/);
  assert.deepEqual(
    validateQuickDraft([{ name: " Colour Print ", amount: "25" }]).options,
    [{ name: "Colour Print", amount: 25 }],
  );
});

/* ---- Money recording with a custom name (real pettyService code) ---- */
const root = new URL("..", import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), "quick-test-"));
for (const f of [
  "lib/quick-services.ts",
  "app/dashboard/lib/billingLedger.ts",
  "app/dashboard/lib/billNumber.ts",
  "app/dashboard/lib/pettyService.ts",
  "app/dashboard/lib/freshStart.ts",
]) {
  const src = readFileSync(join(root, f), "utf8");
  let { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  outputText = outputText
    .replaceAll('require("@/lib/supabase")', 'require("./supabase-stub.js")')
    .replaceAll('require("@/lib/quick-services")', 'require("../../../lib/quick-services.js")');
  outputText = outputText.replace(/require\("(\.[^"]+)\.ts"\)/g, 'require("$1.js")');
  const dest = join(out, f.replace(/\.ts$/, ".js"));
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, outputText);
}
writeFileSync(
  join(out, "app/dashboard/lib/supabase-stub.js"),
  "exports.supabase = { from: () => { throw new Error('no DB in dummy test'); } };\n",
);

/* In-memory localStorage with dummy login + wallets */
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
store.set("loggedInUser", JSON.stringify({ username: "DummyA", role: "staff" }));
store.set("managedWallets", JSON.stringify([
  { name: "Cash", currentBalance: 0 }, { name: "BANK/UPI/GPay", currentBalance: 0 },
]));

const require = createRequire(import.meta.url);
const { createPettyEntry } = require(join(out, "app/dashboard/lib/pettyService.js"));

check("custom-named Quick entry records money under the staff login", () => {
  const result = createPettyEntry({ service: "Colour Print", amount: 25, payment: "cash" });
  assert.equal(result.service, "Colour Print");
  assert.equal(result.staffName, "DummyA");
  const entries = JSON.parse(store.get("serviceEntries"));
  assert.equal(entries.length, 1);
  assert.equal(entries[0].serviceName, "Colour Print");
  assert.equal(entries[0].srvChg, 25); // whole amount = service charge
  assert.equal(entries[0].walletChg, 0);
  assert.equal(entries[0].cashReceived, 25);
  assert.equal(entries[0].petty, true);
  const records = JSON.parse(store.get("performanceRecords"));
  assert.equal(records[0].serviceCharge, 25); // counts toward bonus base
  assert.equal(records[0].staffName, "DummyA");
  const wallets = JSON.parse(store.get("managedWallets"));
  assert.equal(wallets.find((w) => w.name === "Cash").currentBalance, 25);
});

check("built-in names still record; blank/oversize refused, nothing written", () => {
  const ok = createPettyEntry({ service: "Photostat", amount: 5, payment: "gpay" });
  assert.equal(ok.service, "Photostat");
  assert.throws(() => createPettyEntry({ service: "  ", amount: 5, payment: "cash" }));
  assert.throws(() => createPettyEntry({ service: "X", amount: 10001, payment: "cash" }));
  assert.equal(JSON.parse(store.get("serviceEntries")).length, 2);
});

console.log(`\n${passed} checks passed`);
