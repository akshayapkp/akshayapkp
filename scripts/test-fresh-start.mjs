/* Dummy-data tests for Admin Fresh Start (2027-01-01).
   Run: node scripts/test-fresh-start.mjs — fake bills/customers only.
   Covers: authoritative clear (accounts empty, wallet/customer money
   zeroed with lists kept, other tools' data untouched, tombstones,
   epoch marker), the stale-PC epoch gate (pre-epoch local rows
   discarded, post-epoch rows kept, zeroed central wallet/customer
   wins), union merge after gating (empty propagates, nothing
   resurrects), and bill-number restart at AKS-0127-00001. */
import assert from "node:assert";
import {
  ACCOUNTS_CLEAR_KEYS,
  FRESH_START_CONFIRMATION,
  accountRecordMs,
  applyFreshStartEpoch,
  buildFreshStartStore,
  epochOfStore,
  isAfterEpoch,
  makeFreshStartMarker,
  mergeGatedStore,
  zeroCustomerMoney,
  zeroWalletMoney,
} from "../app/dashboard/lib/freshStart.ts";
import { allocateBillNumber } from "../app/dashboard/lib/billNumber.ts";
import { finalizeBillingStore, mergeBillingArrays } from "../app/dashboard/lib/billingLedger.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

const EPOCH = Date.UTC(2027, 0, 1, 4, 30, 0); // 2027-01-01 10:00 IST
const before = EPOCH - 24 * 60 * 60 * 1000;
const after = EPOCH + 60 * 60 * 1000;

const dummyStore = () => ({
  managedServices: [{ id: "1", name: "Dummy Service", srvChg: 50 }],
  managedWallets: [
    { id: "1", name: "Cash", openingBalance: 500, currentBalance: 1500 },
    { id: "2", name: "BANK", openingBalance: 2000, currentBalance: 2500 },
  ],
  walletTransactions: [
    { id: `TX-${before}-abc`, billId: "BILL-1", amount: 500, date: "31 Dec 2026, 10:00 am" },
  ],
  managedCustomers: [
    { id: "CUST-1", name: "Dummy Customer", mobile: "9000000001", email: "d@example.com", address: "Dummy House", totalPaid: 900, cashPaid: 400, gpayPaid: 500, balance: 200, visits: 3, lastVisit: "31/12/2026", recentServices: [{ name: "Dummy" }] },
    { id: "CUST-2", name: "Second Dummy", mobile: "9000000002", totalPaid: 0, balance: 0 },
  ],
  savedBillsList: [{ id: "DRAFT-1", billId: "BILL-DRAFT", customerName: "Dummy" }],
  serviceEntries: [
    { id: "SE-1", billId: `BILL-${before}-x1`, customerName: "Dummy Customer", totalAmount: 700, createdAt: new Date(before).toISOString() },
    { id: "SE-2", billId: "PETTY-1", customerName: "Walk-in", totalAmount: 20 },
  ],
  smart_akshaya_bills: [{ id: "BILL-CREDIT-1", billId: "BILL-CREDIT-1", balance: 200 }],
  performanceRecords: [{ id: "PERF-1", billId: `BILL-${before}-x1`, staffName: "Dummy Staff", serviceCharge: 200 }],
  billedServicesData: [{ id: "BS-1", billId: `BILL-${before}-x1`, totalAmount: 700 }],
  deletedBillIds: ["BILL-OLD-DELETED"],
  billNumberRegistry: [{ id: "AKS-1226-00042", billRef: `BILL-${before}-x1`, createdAt: new Date(before).toISOString() }],
  customerApplications: [{ id: "APP-1", name: "Work status dummy — must stay" }],
});

check("confirmation text is exact", () => {
  assert.equal(FRESH_START_CONFIRMATION, "FRESH START");
});

check("clear: account arrays empty, counts reported", () => {
  const { store, counts } = buildFreshStartStore(dummyStore(), makeFreshStartMarker(EPOCH, "Admin"));
  for (const key of ACCOUNTS_CLEAR_KEYS) assert.deepEqual(store[key], [], key);
  assert.equal(counts.serviceEntries, 2);
  assert.equal(counts.smart_akshaya_bills, 1);
  assert.equal(counts.billNumberRegistry, 1);
});

check("clear: wallet + customer money zero, lists and identity kept", () => {
  const { store, walletsZeroed, customersZeroed } = buildFreshStartStore(dummyStore(), makeFreshStartMarker(EPOCH, "Admin"));
  assert.equal(walletsZeroed, 2);
  assert.deepEqual(store.managedWallets.map((w) => [w.name, w.openingBalance, w.currentBalance]),
    [["Cash", 0, 0], ["BANK", 0, 0]]);
  assert.equal(customersZeroed, 2);
  const c = store.managedCustomers[0];
  assert.equal(c.name, "Dummy Customer");
  assert.equal(c.mobile, "9000000001");
  assert.equal(c.email, "d@example.com");
  assert.deepEqual([c.totalPaid, c.cashPaid, c.gpayPaid, c.balance, c.visits], [0, 0, 0, 0, 0]);
  assert.deepEqual(c.recentServices, []);
  assert.equal(c.lastVisit, "");
});

check("clear: services and other tools' data untouched", () => {
  const { store } = buildFreshStartStore(dummyStore(), makeFreshStartMarker(EPOCH, "Admin"));
  assert.deepEqual(store.managedServices, dummyStore().managedServices);
  assert.deepEqual(store.customerApplications, dummyStore().customerApplications);
});

check("clear: old bill ids tombstoned, marker set", () => {
  const { store, tombstonedBillIds } = buildFreshStartStore(dummyStore(), makeFreshStartMarker(EPOCH, "Admin"));
  for (const id of [`BILL-${before}-x1`, "PETTY-1", "BILL-CREDIT-1", "BILL-DRAFT", "BILL-OLD-DELETED"]) {
    assert.ok(store.deletedBillIds.includes(id), id);
  }
  assert.ok(tombstonedBillIds >= 4);
  assert.equal(epochOfStore(store), EPOCH);
  assert.equal(store.freshStartEpoch[0].by, "Admin");
  assert.equal(store.freshStartEpoch[0].version, 1);
});

check("zero helpers keep unknown fields", () => {
  assert.equal(zeroWalletMoney({ id: "9", name: "CSC", currentBalance: 70, note: "keep" }).note, "keep");
  const c = zeroCustomerMoney({ name: "X", mobile: "1", remarks: "keep", balance: 5 });
  assert.equal(c.remarks, "keep");
  assert.equal(c.balance, 0);
});

check("record time parsing across account shapes", () => {
  assert.equal(accountRecordMs({ billId: `BILL-${before}-x` }), before);
  assert.equal(accountRecordMs({ createdAt: new Date(before).toISOString() }), before);
  assert.equal(accountRecordMs({ id: `TX-${before}-abc`, date: "31 Dec 2026, 10:00 am" }), before);
  // Expense date-only = IST midnight.
  assert.equal(accountRecordMs({ date: "2027-01-01" }), Date.UTC(2026, 11, 31, 18, 30));
  assert.ok(Number.isNaN(accountRecordMs({ id: "no-time" })));
  assert.equal(isAfterEpoch({ createdAt: new Date(after).toISOString() }, EPOCH), true);
  assert.equal(isAfterEpoch({ createdAt: new Date(before).toISOString() }, EPOCH), false);
  assert.equal(isAfterEpoch({ id: "undated" }, EPOCH), false);
});

check("stale PC gate: pre-epoch rows discarded, post-epoch kept", () => {
  const remote = buildFreshStartStore(dummyStore(), makeFreshStartMarker(EPOCH, "Admin")).store;
  const staleLocal = dummyStore(); // this PC never saw the clear
  staleLocal.serviceEntries.push({ id: "SE-NEW", billId: `BILL-${after}-new`, createdAt: new Date(after).toISOString(), totalAmount: 100 });
  const gate = applyFreshStartEpoch(remote, staleLocal);
  assert.equal(gate.isNewer, true);
  assert.equal(gate.epoch, EPOCH);
  assert.deepEqual(gate.local.serviceEntries.map((r) => r.id), ["SE-NEW"]);
  assert.deepEqual(gate.local.performanceRecords, []);
  assert.deepEqual(gate.local.smart_akshaya_bills, []);
  assert.deepEqual(gate.local.walletTransactions, []);
  assert.deepEqual(gate.local.billNumberRegistry, []);
  assert.ok(gate.discarded >= 6);
});

check("stale PC gate: zeroed central wallet/customer wins, local-only kept zeroed", () => {
  const remote = buildFreshStartStore(dummyStore(), makeFreshStartMarker(EPOCH, "Admin")).store;
  const staleLocal = dummyStore();
  staleLocal.managedCustomers.push({ id: "CUST-3", name: "Local Only", mobile: "9000000003", balance: 300, totalPaid: 300 });
  staleLocal.managedWallets.push({ id: "3", name: "LocalWallet", currentBalance: 999 });
  const gate = applyFreshStartEpoch(remote, staleLocal);
  // Rows central has are dropped locally so central zeroed copy wins merge.
  assert.deepEqual(gate.local.managedCustomers.map((c) => c.id), ["CUST-3"]);
  assert.equal(gate.local.managedCustomers[0].balance, 0);
  assert.deepEqual(gate.local.managedWallets.map((w) => w.id), ["3"]);
  assert.equal(gate.local.managedWallets[0].currentBalance, 0);
  // Marker adopted: second gate is a no-op.
  const again = applyFreshStartEpoch(remote, gate.local);
  assert.equal(again.isNewer, false);
});

check("gate is a no-op before any Fresh Start / when epoch known", () => {
  const local = dummyStore();
  assert.equal(applyFreshStartEpoch({}, local).isNewer, false);
  assert.equal(applyFreshStartEpoch(null, local).isNewer, false);
  const remote = buildFreshStartStore(dummyStore(), makeFreshStartMarker(EPOCH, "Admin")).store;
  const known = { ...dummyStore(), freshStartEpoch: remote.freshStartEpoch };
  const gate = applyFreshStartEpoch(remote, known);
  assert.equal(gate.isNewer, false);
  assert.equal(gate.local.serviceEntries.length, 2); // normal union sync untouched
});

check("union merge after gate: empty propagates, nothing resurrects", () => {
  const remote = buildFreshStartStore(dummyStore(), makeFreshStartMarker(EPOCH, "Admin")).store;
  const gate = applyFreshStartEpoch(remote, dummyStore());
  const merged = mergeGatedStore(remote, gate.local);
  for (const key of ACCOUNTS_CLEAR_KEYS) assert.deepEqual(merged[key], [], key);
  assert.deepEqual(merged.managedWallets.map((w) => w.currentBalance), [0, 0]);
  assert.deepEqual(merged.managedCustomers.map((c) => c.balance), [0, 0]);
  assert.equal(merged.managedCustomers.length, 2);
  assert.equal(epochOfStore(merged), EPOCH);
  assert.ok(merged.deletedBillIds.includes(`BILL-${before}-x1`));
});

check("post-epoch bill on stale PC survives merge, tombstoned old bill does not", () => {
  const remote = buildFreshStartStore(dummyStore(), makeFreshStartMarker(EPOCH, "Admin")).store;
  const staleLocal = dummyStore();
  staleLocal.serviceEntries.push({ id: "SE-NEW", billId: `BILL-${after}-new`, createdAt: new Date(after).toISOString() });
  const merged = mergeGatedStore(remote, applyFreshStartEpoch(remote, staleLocal).local);
  assert.deepEqual(merged.serviceEntries.map((r) => r.id), ["SE-NEW"]);
});

check("merge integration: epoch gate + billing tombstones/version pruning together", () => {
  // Central after Fresh Start, with money-sync tombstones preserved.
  const central = buildFreshStartStore(
    { ...dummyStore(), billingTombstones: [
      { id: "TOMB:savedBillsList:DRAFT-NEW", scope: "savedBillsList", recordId: "DRAFT-NEW", reason: "draft-completed", at: after },
    ] },
    makeFreshStartMarker(EPOCH, "Admin"),
  ).store;
  assert.equal(central.billingTombstones.length, 1); // clear preserves tombstones
  // Stale PC: pre-clear rows + one genuine post-clear bill (edited to
  // v2 centrally-known shape) + its completed draft.
  const staleLocal = dummyStore();
  staleLocal.billingTombstones = [];
  staleLocal.serviceEntries.push(
    { id: "SE-NEW-V1", billId: `BILL-${after}-new`, billVersion: 1, createdAt: new Date(after).toISOString() },
    { id: "SE-NEW-V2", billId: `BILL-${after}-new`, billVersion: 2, createdAt: new Date(after).toISOString() },
  );
  staleLocal.savedBillsList.push({ id: "DRAFT-NEW", billId: `BILL-${after}-new`, createdAt: new Date(after).toISOString() });
  const gated = applyFreshStartEpoch(central, staleLocal).local;
  const merged = {};
  for (const key of ["serviceEntries", "savedBillsList", "deletedBillIds", "billingTombstones", "freshStartEpoch"]) {
    merged[key] = mergeBillingArrays(central[key] || [], gated[key] || [], key, { localWins: false });
  }
  const finalized = finalizeBillingStore(merged);
  // Pre-clear rows gone, superseded v1 pruned, completed draft tombstoned.
  assert.deepEqual(finalized.serviceEntries.map((r) => r.id), ["SE-NEW-V2"]);
  assert.deepEqual(finalized.savedBillsList, []);
  // Both markers survive the merge for the next PC.
  assert.equal(epochOfStore(finalized), EPOCH);
  assert.equal(finalized.billingTombstones.length, 1);
  assert.ok(finalized.deletedBillIds.includes(`BILL-${before}-x1`));
});

check("bill number restarts at AKS-0127-00001 after clear", () => {
  // Minimal localStorage stub over the cleared store.
  const cleared = buildFreshStartStore(dummyStore(), makeFreshStartMarker(EPOCH, "Admin")).store;
  const backing = new Map(Object.entries(cleared).map(([k, v]) => [k, JSON.stringify(v)]));
  globalThis.localStorage = {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => backing.set(k, String(v)),
  };
  try {
    const number = allocateBillNumber(`BILL-${after}-first`, after);
    assert.equal(number, "AKS-0127-00001");
  } finally {
    delete globalThis.localStorage;
  }
});

console.log(`\n${passed} checks passed`);
