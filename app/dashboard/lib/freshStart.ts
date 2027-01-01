// Admin Fresh Start (2027-01-01, Irfan directed): clear ALL accounts —
// bills, credit, saved bills, wallet transactions + balances, customer
// balances, expenses, salary history, pending bills, attendance and
// Staff Performance — so the centre starts empty (first new bill is
// AKS-0127-00001). Customer list, services, staff logins, settings,
// resumes, forms, contacts and every other tool's data/history stay.
//
// The hard part is sync: accounts live in the central shared blob
// (feature_permissions row 999999) AND in every PC's localStorage, and
// the merge is a union — a stale PC would upload everything back.
// Fresh Start therefore writes an epoch marker (freshStartEpoch, a
// shared key holding [{id, epoch, version, at, by}]) into the central
// blob and into deletedBillIds tombstones for every old bill id.
// Every merge site that unions accounts keys must run the local store
// through applyFreshStartEpoch() first: when the central epoch is
// newer than this PC's, local-only account rows created at/before the
// epoch (or with no readable time) are discarded, zeroed wallet /
// customer rows from central win over stale local balances, and the
// local-only account keys (expenses, salary history, pending bills,
// attendance logs) are filtered the same way. Rows genuinely created
// AFTER the epoch on that PC survive, so work done after the clear is
// never eaten. Empty arrays then propagate because the gated local
// store no longer resurrects the old rows.
//
// Server side (app/api/fresh-start/route.ts, admin session + typed
// "FRESH START" confirmation) does the authoritative clear: central
// blob, legacy akshaya_shared_records billing rows, staff_attendance.
// This PC then mirrors the cleared store into localStorage.

import { billCreatedMs } from "./billNumber.ts";

export const FRESH_START_KEY = "freshStartEpoch";
export const FRESH_START_VERSION = 1;
export const FRESH_START_CONFIRMATION = "FRESH START";

/** Shared-blob account keys emptied by Fresh Start. */
export const ACCOUNTS_CLEAR_KEYS = [
  "serviceEntries",
  "billedServicesData",
  "performanceRecords",
  "smart_akshaya_bills",
  "savedBillsList",
  "walletTransactions",
  "billNumberRegistry",
] as const;

/** Account keys that exist only in each PC's localStorage. */
export const LOCAL_ONLY_CLEAR_KEYS = [
  "expensesData",
  "salaryHistory",
  "pendingBills",
  "staff_attendance_logs",
  "savedBills", // legacy draft fallback key read by Saved Bills page
] as const;

/** Legacy akshaya_shared_records storage_keys holding billing rows
 *  (app/api/billing-storage). Settings keys in that table stay. */
export const LEGACY_SHARED_RECORD_KEYS = [
  "serviceEntries",
  "billedServicesData",
  "performanceRecords",
  "smart_akshaya_bills",
  "savedBillsList",
] as const;

export interface FreshStartMarker {
  id: string;
  epoch: number;
  version: number;
  at: string;
  by: string;
}

export type SharedStoreLike = Record<string, any[]>;

export function makeFreshStartMarker(epoch: number, by: string): FreshStartMarker {
  return {
    id: `fresh-start-${epoch}`,
    epoch,
    version: FRESH_START_VERSION,
    at: new Date(epoch).toISOString(),
    by: String(by || ""),
  };
}

/** Newest epoch in a marker value (array of markers, one marker, or a
 *  bare number). 0 when there has never been a Fresh Start. */
export function epochOfValue(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (Array.isArray(value)) {
    return value.reduce((max, item) => Math.max(max, epochOfValue(item)), 0);
  }
  if (value && typeof value === "object") {
    const epoch = Number((value as any).epoch);
    return Number.isFinite(epoch) && epoch > 0 ? epoch : 0;
  }
  return 0;
}

export function epochOfStore(store: SharedStoreLike | null | undefined): number {
  return epochOfValue(store?.[FRESH_START_KEY]);
}

/**
 * Creation time (ms) of an account row, for the epoch gate. Reuses the
 * bill-number parser (embedded id timestamp, ISO fields, DD/MM/YYYY),
 * then the other shapes account rows carry: expense/salary date-only
 * (YYYY-MM-DD, read as IST midnight), attendance login_at, and the
 * wallet-transaction "01 Jan 2027, 10:30 am" string. NaN when no time
 * can be read — the gate treats that as pre-epoch (safe direction:
 * an undated stale row never resurrects cleared accounts).
 */
export function accountRecordMs(row: any): number {
  if (!row || typeof row !== "object") return NaN;
  // Strong times first (embedded id timestamp, ISO createdAt/timestamp
  // via billCreatedMs). Date-only fields are handled below as IST
  // midnight — billCreatedMs would read "2027-01-01" as UTC midnight,
  // 5.5 hours late, which could keep a pre-clear expense alive.
  const hasStrongTime =
    [row.billId, row.billID, row.invoiceId, row.id].some((v) =>
      /-(\d{13})-/.test(String(v ?? "")),
    ) ||
    [row.createdAt, row.timestamp].some((v) => {
      const ms = new Date(String(v ?? "")).getTime();
      return Number.isFinite(ms) && ms > 0;
    });
  if (hasStrongTime) {
    const fromBill = billCreatedMs(row);
    if (Number.isFinite(fromBill) && fromBill > 0) return fromBill;
  }
  for (const field of ["paymentDate", "expenseDate", "attendanceDate", "loginAt", "login_at", "date", "dateTime"]) {
    const raw = String(row[field] ?? "").trim();
    if (!raw) continue;
    const dateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnly) {
      // IST wall-clock midnight.
      return (
        Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])) -
        (5 * 60 + 30) * 60 * 1000
      );
    }
    const parsed = new Date(raw).getTime();
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  // DD/MM/YYYY dateTime shapes (credit / billed rows without a strong time).
  const fromBill = billCreatedMs(row);
  return Number.isFinite(fromBill) && fromBill > 0 ? fromBill : NaN;
}

/** True when the row was created after the epoch (kept by the gate). */
export function isAfterEpoch(row: any, epoch: number): boolean {
  if (!epoch) return true;
  const ms = accountRecordMs(row);
  return Number.isFinite(ms) && ms > epoch;
}

const CUSTOMER_MONEY_FIELDS = [
  "totalPaid",
  "cashPaid",
  "gpayPaid",
  "balance",
  "creditBalance",
  "pendingAmount",
  "totalAmount",
  "visits",
] as const;

/** Customer row with every money/history field zeroed; identity kept
 *  (name, mobile, email, address, remarks, customer id). */
export function zeroCustomerMoney<T extends Record<string, any>>(customer: T): T {
  const next: Record<string, any> = { ...customer };
  for (const field of CUSTOMER_MONEY_FIELDS) {
    if (field in next) next[field] = 0;
  }
  // Always present the fields Customer Details reads, even if an old
  // imported row never had them.
  next.totalPaid = 0;
  next.cashPaid = 0;
  next.gpayPaid = 0;
  next.balance = 0;
  if ("recentServices" in next) next.recentServices = [];
  if ("lastVisit" in next) next.lastVisit = "";
  return next as T;
}

/** Wallet row zeroed (opening + current); id/name kept so Service
 *  Entry wallet selects keep working from ₹0. */
export function zeroWalletMoney<T extends Record<string, any>>(wallet: T): T {
  return { ...wallet, openingBalance: 0, currentBalance: 0 };
}

const billIdsOf = (rows: any[]): string[] => {
  const ids: string[] = [];
  for (const row of rows || []) {
    if (!row || typeof row !== "object") continue;
    for (const field of ["billId", "billID", "invoiceId"]) {
      const value = String(row[field] ?? "").trim();
      if (value) ids.push(value);
    }
    // Legacy rows whose id IS the bill id (credit ledger shape).
    const id = String(row.id ?? "").trim();
    if (id && /^(BILL|PETTY)-/.test(id)) ids.push(id);
  }
  return ids;
};

export interface FreshStartStoreResult {
  store: SharedStoreLike;
  counts: Record<string, number>;
  tombstonedBillIds: number;
  walletsZeroed: number;
  customersZeroed: number;
}

/**
 * The authoritative cleared store: account arrays empty, wallets and
 * customer money zeroed (lists kept), every old bill id tombstoned in
 * deletedBillIds, epoch marker set. Every other key in the blob
 * (managedServices, customerApplications, tool data…) is preserved
 * untouched. Pure — used by the server route and dummy tests.
 */
export function buildFreshStartStore(
  current: SharedStoreLike | null | undefined,
  marker: FreshStartMarker,
): FreshStartStoreResult {
  const source: SharedStoreLike =
    current && typeof current === "object" ? current : {};
  const store: SharedStoreLike = { ...source };
  const counts: Record<string, number> = {};

  const tombstones = new Set(
    (Array.isArray(source.deletedBillIds) ? source.deletedBillIds : []).map(String),
  );
  let tombstonedBillIds = 0;
  for (const key of ACCOUNTS_CLEAR_KEYS) {
    const rows = Array.isArray(source[key]) ? source[key] : [];
    counts[key] = rows.length;
    for (const id of billIdsOf(rows)) {
      if (!tombstones.has(id)) {
        tombstones.add(id);
        tombstonedBillIds += 1;
      }
    }
    store[key] = [];
  }
  store.deletedBillIds = Array.from(tombstones);

  const wallets = Array.isArray(source.managedWallets) ? source.managedWallets : [];
  store.managedWallets = wallets.map((w: any) =>
    w && typeof w === "object" ? zeroWalletMoney(w) : w,
  );

  const customers = Array.isArray(source.managedCustomers) ? source.managedCustomers : [];
  store.managedCustomers = customers.map((c: any) =>
    c && typeof c === "object" ? zeroCustomerMoney(c) : c,
  );

  store[FRESH_START_KEY] = [marker];

  return {
    store,
    counts,
    tombstonedBillIds,
    walletsZeroed: wallets.length,
    customersZeroed: customers.length,
  };
}

const identityOf = (item: any, key: string): string => {
  const id = item?.id ?? item?.billId ?? item?.staffId;
  if (id !== undefined && id !== null && String(id).trim() !== "") {
    return `id:${String(id)}`;
  }
  if (key === "managedCustomers") {
    return `customer:${String(item?.mobile ?? "").trim()}:${String(item?.name ?? "").trim().toLowerCase()}`;
  }
  return `value:${JSON.stringify(item)}`;
};

export interface EpochGateResult {
  /** Local store safe to feed into the existing union merge. */
  local: SharedStoreLike;
  epoch: number;
  /** True when central had a Fresh Start this PC had not seen: the
   *  caller must let empty arrays overwrite localStorage (no
   *  empty-write guard) and clear local-only account keys. */
  isNewer: boolean;
  discarded: number;
}

/**
 * Gate a PC's local store against the central epoch before union
 * merging. No-op when this PC already knows the epoch (normal sync).
 * When central is newer:
 *  - account-clear keys: local rows survive only if created after the
 *    epoch (post-clear work on this PC is never eaten);
 *  - managedWallets / managedCustomers: rows central already has are
 *    dropped locally so the zeroed central copy wins the merge;
 *    local-only rows are kept with money zeroed (list preserved);
 *  - deletedBillIds / managedServices / everything else: untouched;
 *  - the marker itself is adopted so the next sync is a no-op.
 */
export function applyFreshStartEpoch(
  remote: SharedStoreLike | null | undefined,
  local: SharedStoreLike,
): EpochGateResult {
  const epoch = epochOfStore(remote);
  const localEpoch = epochOfStore(local);
  if (!epoch || epoch <= localEpoch) {
    return { local, epoch: Math.max(epoch, localEpoch), isNewer: false, discarded: 0 };
  }

  const gated: SharedStoreLike = { ...local };
  let discarded = 0;

  for (const key of ACCOUNTS_CLEAR_KEYS) {
    const rows = Array.isArray(local[key]) ? local[key] : [];
    const kept = rows.filter((row: any) => isAfterEpoch(row, epoch));
    discarded += rows.length - kept.length;
    gated[key] = kept;
  }

  for (const key of ["managedWallets", "managedCustomers"] as const) {
    const remoteIds = new Set(
      (Array.isArray(remote?.[key]) ? remote[key] : []).map((item: any) =>
        identityOf(item, key),
      ),
    );
    const rows = Array.isArray(local[key]) ? local[key] : [];
    gated[key] = rows
      .filter((item: any) => item && typeof item === "object" && !remoteIds.has(identityOf(item, key)))
      .map((item: any) => (key === "managedWallets" ? zeroWalletMoney(item) : zeroCustomerMoney(item)));
  }

  gated[FRESH_START_KEY] = Array.isArray(remote?.[FRESH_START_KEY])
    ? remote[FRESH_START_KEY]
    : [makeFreshStartMarker(epoch, "")];

  return { local: gated, epoch, isNewer: true, discarded };
}

/* ------------------------- localStorage layer ------------------------- */

const readLocalArray = (key: string): any[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export function localFreshStartEpoch(): number {
  if (typeof window === "undefined") return 0;
  return epochOfValue(readLocalArray(FRESH_START_KEY));
}

/**
 * When this PC first sees a newer epoch, its local-only account keys
 * (expenses, salary history, pending bills, attendance logs, legacy
 * drafts) get the same gate: only rows created after the epoch stay.
 * Returns how many rows were removed. Safe to call repeatedly.
 */
export function propagateEpochToLocalOnlyKeys(epoch: number): number {
  if (typeof window === "undefined" || !epoch) return 0;
  if (localFreshStartEpoch() >= epoch) return 0;
  let removed = 0;
  for (const key of LOCAL_ONLY_CLEAR_KEYS) {
    const rows = readLocalArray(key);
    if (!rows.length) continue;
    const kept = rows.filter((row: any) => isAfterEpoch(row, epoch));
    removed += rows.length - kept.length;
    try {
      localStorage.setItem(key, JSON.stringify(kept));
    } catch { /* storage full/blocked: central epoch still protects sync */ }
  }
  return removed;
}

/** Adopt the marker on this PC (after gating + local-only clear). */
export function adoptFreshStartMarker(markerValue: unknown): void {
  if (typeof window === "undefined") return;
  const epoch = epochOfValue(markerValue);
  if (!epoch || localFreshStartEpoch() >= epoch) return;
  try {
    localStorage.setItem(
      FRESH_START_KEY,
      JSON.stringify(Array.isArray(markerValue) ? markerValue : [makeFreshStartMarker(epoch, "")]),
    );
  } catch { /* best-effort */ }
}

/**
 * One call for merge sites: gate the local store, clear local-only
 * account keys, adopt the marker. Returns the gated local store and
 * whether empty arrays must overwrite localStorage.
 */
export function gateLocalStoreForEpoch(
  remote: SharedStoreLike | null | undefined,
  local: SharedStoreLike,
): EpochGateResult {
  const result = applyFreshStartEpoch(remote, local);
  if (result.isNewer) {
    propagateEpochToLocalOnlyKeys(result.epoch);
    adoptFreshStartMarker(remote?.[FRESH_START_KEY]);
  }
  return result;
}

/**
 * Mirror a cleared store into this PC (the PC that ran Fresh Start):
 * shared keys written as-is (empties included), local-only account
 * keys emptied, marker adopted. Login/settings/tool keys untouched.
 */
export function applyFreshStartToThisPc(store: SharedStoreLike): Record<string, number> {
  const counts: Record<string, number> = {};
  if (typeof window === "undefined") return counts;
  for (const key of LOCAL_ONLY_CLEAR_KEYS) {
    counts[key] = readLocalArray(key).length;
    try {
      localStorage.setItem(key, "[]");
    } catch { /* best-effort */ }
  }
  // Only the shared-sync keys are mirrored; other blob keys (work
  // status applications etc.) are not localStorage stores.
  const mirrorKeys = [
    "managedServices", "managedWallets", "walletTransactions",
    "managedCustomers", "savedBillsList", "serviceEntries",
    "smart_akshaya_bills", "performanceRecords", "billedServicesData",
    "deletedBillIds", "billNumberRegistry", "billingTombstones",
    FRESH_START_KEY,
  ];
  for (const key of mirrorKeys) {
    const value = store[key];
    if (!Array.isArray(value)) continue;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch { /* best-effort */ }
  }
  return counts;
}

/**
 * Union-merge a gated local store over the central store (local copy
 * wins per identity, same as Service Entry sync). Used by read sites
 * that mirror the result into localStorage so a Fresh Start's empty
 * arrays reach this PC even before Service Entry is opened.
 */
export function mergeGatedStore(
  remote: SharedStoreLike | null | undefined,
  gatedLocal: SharedStoreLike,
): SharedStoreLike {
  const keys = new Set([
    ...Object.keys(remote || {}),
    ...Object.keys(gatedLocal || {}),
  ]);
  const merged: SharedStoreLike = {};
  for (const key of keys) {
    const byIdentity = new Map<string, any>();
    for (const item of Array.isArray(remote?.[key]) ? remote[key] : []) {
      if (item && typeof item === "object") byIdentity.set(identityOf(item, key), item);
      else if (key === "deletedBillIds") byIdentity.set(`value:${String(item)}`, item);
    }
    for (const item of Array.isArray(gatedLocal?.[key]) ? gatedLocal[key] : []) {
      if (item && typeof item === "object") byIdentity.set(identityOf(item, key), item);
      else if (key === "deletedBillIds") byIdentity.set(`value:${String(item)}`, item);
    }
    merged[key] = Array.from(byIdentity.values());
  }
  const deletedIds = new Set((merged.deletedBillIds || []).map(String));
  if (deletedIds.size) {
    for (const key of Object.keys(merged)) {
      if (key === "deletedBillIds") continue;
      merged[key] = merged[key].filter(
        (item: any) =>
          !item ||
          typeof item !== "object" ||
          !deletedIds.has(
            String(item.billId || item.billID || item.invoiceId || item.billNumber || item.id || ""),
          ),
      );
    }
  }
  return merged;
}

const MIRROR_KEYS = [
  "managedServices", "managedWallets", "walletTransactions",
  "managedCustomers", "savedBillsList", "serviceEntries",
  "smart_akshaya_bills", "performanceRecords", "billedServicesData",
  "deletedBillIds", "billNumberRegistry", "billingTombstones",
  FRESH_START_KEY,
];

/** Write shared-sync keys to localStorage, empties included. */
export function writeSharedStoreToLocal(store: SharedStoreLike): void {
  if (typeof window === "undefined") return;
  for (const key of MIRROR_KEYS) {
    const value = store[key];
    if (!Array.isArray(value)) continue;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch { /* best-effort */ }
  }
}
