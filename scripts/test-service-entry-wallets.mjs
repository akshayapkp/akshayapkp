// Regression test: "wallet select not coming" in Service Entry / Expenses.
// Run: node scripts/test-service-entry-wallets.mjs
import assert from "node:assert";
import {
  parseManagedWallets,
  filterWalletOptions,
  loadWalletOptions,
  ensureManagedWallets,
  DEFAULT_MANAGED_WALLETS,
} from "../app/dashboard/lib/wallets.ts";

// Minimal localStorage stub (loadWalletOptions/ensureManagedWallets use it).
const store = new Map();
globalThis.window = globalThis;
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

// 1. The exact bug: central sync stored "[]" -> select must still show wallets.
store.set("managedWallets", "[]");
let opts = loadWalletOptions({ excludeCash: true });
assert.deepEqual(opts.map((w) => w.name), ["BANK", "Edistrict", "CSC"], "empty [] must fall back");

// 2. Missing key (fresh browser, Wallet Management never opened).
store.delete("managedWallets");
opts = loadWalletOptions({ excludeCash: true });
assert.equal(opts.length, 3, "missing key must fall back");

// 3. Corrupt JSON.
store.set("managedWallets", "{not json");
assert.equal(loadWalletOptions({ excludeCash: true }).length, 3, "corrupt must fall back");

// 4. One nameless record must not kill the whole list (old code threw).
store.set("managedWallets", JSON.stringify([
  { id: "9" },
  { id: "2", name: "BANK", currentBalance: 500 },
  null,
  { id: "3", name: " Edistrict ", currentBalance: "250" },
]));
opts = loadWalletOptions({ excludeCash: true });
assert.deepEqual(opts.map((w) => w.name), ["BANK", "Edistrict"]);
assert.equal(opts[1].currentBalance, 250);

// 5. Real stored wallets are used as-is (balances preserved, Cash excluded).
store.set("managedWallets", JSON.stringify([
  { id: "1", name: "Cash", currentBalance: 100 },
  { id: "2", name: "BANK", currentBalance: 50717.21 },
  { id: "5", name: "My Wallet", currentBalance: 42 },
]));
opts = loadWalletOptions({ excludeCash: true });
assert.deepEqual(opts.map((w) => w.name), ["BANK", "My Wallet"]);
assert.equal(opts[0].currentBalance, 50717.21);

// 6. Expenses filter: Cash/BANK only; falls back when none stored match.
opts = loadWalletOptions({ onlyNames: ["cash", "bank"] });
assert.deepEqual(opts.map((w) => w.name), ["Cash", "BANK"]);
store.set("managedWallets", JSON.stringify([{ id: "3", name: "Edistrict", currentBalance: 0 }]));
opts = loadWalletOptions({ onlyNames: ["cash", "bank"] });
assert.deepEqual(opts.map((w) => w.name), ["Cash", "BANK"], "expenses fallback");

// 7. ensureManagedWallets seeds storage only when empty; never overwrites real.
store.set("managedWallets", "[]");
const seeded = ensureManagedWallets();
assert.equal(seeded.length, DEFAULT_MANAGED_WALLETS.length);
assert.equal(parseManagedWallets(store.get("managedWallets")).length, 4, "seeded to storage");
store.set("managedWallets", JSON.stringify([{ id: "2", name: "BANK", currentBalance: 999 }]));
const kept = ensureManagedWallets();
assert.equal(kept[0].currentBalance, 999, "real balance untouched");

// 8. Duplicate names deduped (first wins).
assert.equal(parseManagedWallets(JSON.stringify([
  { name: "BANK", currentBalance: 1 }, { name: "bank", currentBalance: 2 },
])).length, 1);

// 9. filter helper sanity.
assert.equal(filterWalletOptions(DEFAULT_MANAGED_WALLETS, { excludeCash: true }).length, 3);

console.log("test-service-entry-wallets: all assertions passed");
