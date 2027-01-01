// Shared billing-ledger helpers for Service Entry and its linked pages
// (Billed Services, Credit Details, Customer Details, Staff Performance,
// Wallet). One place for the money math so every page tallies the same way.
//
// Money model (unchanged from the existing app):
//   billTotal   = sum((walletChg/deptFee + srvChg) * qty)
//   totalAmount = billTotal + previousBalance
//   balance     = totalAmount - (cash + gpay)   (>0 => credit)
// Wallet effects of completing a bill:
//   dept fee deducted (OUT) from each item's wallet,
//   gpay credited (IN) to BANK/UPI wallet, cash credited (IN) to Cash wallet.

export const round2 = (n: number): number =>
  Math.round((Number(n) || 0) * 100) / 100;

/**
 * Split `amount` across item totals proportionally, in exact paise.
 * The last non-zero item absorbs the rounding remainder, so the shares
 * always sum EXACTLY to round2(amount) — no paise drift between
 * Billed Services, Credit and Customer totals.
 */
export function allocateShares(amount: number, itemTotals: number[]): number[] {
  const total = itemTotals.reduce((s, v) => s + (Number(v) || 0), 0);
  const target = round2(amount);
  if (itemTotals.length === 0) return [];
  if (total <= 0) {
    // Free items but money moved (e.g. settling a previous balance):
    // park the whole amount on the first item so shares still sum exact.
    return itemTotals.map((_, i) => (i === 0 ? target : 0));
  }
  const shares = itemTotals.map((v) => round2((target * (Number(v) || 0)) / total));
  const drift = round2(target - shares.reduce((s, v) => s + v, 0));
  if (drift !== 0) {
    for (let i = shares.length - 1; i >= 0; i--) {
      if (itemTotals[i] > 0) { shares[i] = round2(shares[i] + drift); break; }
    }
  }
  return shares;
}

/** Dedupe bill-summary records (performanceRecords / credit bills) by bill id. */
export function dedupeByBillId<T extends Record<string, any>>(rows: T[]): T[] {
  const seen = new Set<string>();
  return (Array.isArray(rows) ? rows : []).filter((row, index) => {
    const billId = String(row?.billId || row?.billID || row?.invoiceId || row?.billNumber || "").trim();
    const id = String(row?.id || "").trim();
    const identity = billId ? `bill:${billId}` : id ? `id:${id}` : `row:${index}`;
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}

export interface WalletEffect { walletName: string; delta: number; label: string }

/**
 * Net wallet delta per wallet for one bill state. `sign=+1` applies the
 * bill, `sign=-1` reverses it (edit/delete). Cash/gpay wallet resolution
 * mirrors Service Entry: gpay -> BANK/UPI/GPay wallet, cash -> Cash wallet,
 * falling back to the first wallet only when no match exists.
 */
export function walletEffectsForBill(
  items: any[], cash: number, gpay: number, walletNames: string[], sign: 1 | -1,
): WalletEffect[] {
  const effects: WalletEffect[] = [];
  for (const item of items || []) {
    const amt = round2(Number(item.walletChg ?? item.deptChg ?? item.deptFee ?? 0) * Number(item.qty ?? item.quantity ?? 1));
    const name = String(item.wallet || item.defaultWallet || "").trim();
    if (amt !== 0 && name && name !== "Select Wallet") {
      effects.push({ walletName: name, delta: round2(-sign * amt), label: `Dept fee: ${item.name || item.serviceName || "Service"}` });
    }
  }
  const pick = (needles: string[]) =>
    walletNames.find((n) => needles.some((k) => n.toLowerCase().includes(k))) || walletNames[0] || "";
  if (Number(gpay) !== 0) {
    const name = pick(["bank", "upi", "gpay"]);
    if (name) effects.push({ walletName: name, delta: round2(sign * Number(gpay)), label: "Customer UPI/GPay payment" });
  }
  if (Number(cash) !== 0) {
    const name = pick(["cash"]);
    if (name) effects.push({ walletName: name, delta: round2(sign * Number(cash)), label: "Customer cash payment" });
  }
  return effects;
}

const readArray = (key: string): any[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
};

/**
 * Apply wallet effects to managedWallets + walletTransactions.
 * Every transaction is tagged with billId so edit/delete can be audited.
 * Returns wallet names that could not be found (effect skipped, never
 * silently credited to a wrong wallet when a named wallet is missing).
 */
export function applyWalletEffects(
  effects: WalletEffect[], billId: string, staffName: string, kind: string,
): string[] {
  const wallets = readArray("managedWallets");
  if (wallets.length === 0) return effects.map((e) => e.walletName);
  const transactions = readArray("walletTransactions");
  const timestamp = new Date().toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: true,
  });
  const missing: string[] = [];
  for (const effect of effects) {
    if (effect.delta === 0) continue;
    const idx = wallets.findIndex(
      (w: any) => String(w.name || "").trim().toLowerCase() === effect.walletName.trim().toLowerCase(),
    );
    if (idx === -1) { missing.push(effect.walletName); continue; }
    wallets[idx].currentBalance = round2(Number(wallets[idx].currentBalance || 0) + effect.delta);
    wallets[idx].lastUpdated = timestamp;
    transactions.unshift({
      id: `TX-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      billId,
      walletId: wallets[idx].id,
      walletName: wallets[idx].name,
      wallet: wallets[idx].name,
      type: effect.delta >= 0 ? "IN" : "OUT",
      amount: Math.abs(effect.delta),
      balanceAfter: wallets[idx].currentBalance,
      description: `${kind}: ${effect.label} (${billId})`,
      date: timestamp,
      dateTime: timestamp,
      staffName,
    });
  }
  localStorage.setItem("managedWallets", JSON.stringify(wallets));
  localStorage.setItem("walletTransactions", JSON.stringify(transactions));
  return missing;
}

/* ------------------------------------------------------------------ */
/* Sync resurrection guard: bill versions + scoped tombstones.        */
/*                                                                    */
/* The shared store syncs by UNION merge (remote + local rows by id), */
/* so a row removed on one PC comes back from any PC/central snapshot */
/* that still holds it. Editing / credit-settling a bill rewrites its */
/* serviceEntries rows under NEW row ids, so the old rows resurrect   */
/* beside the new ones and money double-counts on the next reversal.  */
/*                                                                    */
/* Two defences, both carried in the shared store itself:             */
/*  1. Every completion stamps billVersion (incremented per rewrite)  */
/*     + billUpdatedAt on the bill's rows. On merge, only the highest */
/*     version's rows survive for a bill — stale rows are dropped     */
/*     even if they arrive from a PC that never saw the edit.         */
/*  2. Scoped tombstones (`billingTombstones` shared key) record each */
/*     removed row id per store, so a completed draft / settled       */
/*     credit / superseded entry can never reappear. A tombstone     */
/*     with a version only kills rows older than that version, so a   */
/*     bill legitimately re-entering credit after an edit (higher     */
/*     version) is not killed by its earlier settle tombstone.        */
/* ------------------------------------------------------------------ */

export const BILLING_TOMBSTONES_KEY = "billingTombstones";

export interface BillingTombstone {
  id: string;
  scope: string;
  recordId: string;
  billId?: string;
  /** Kills only rows with billVersion < version; absent = kills any. */
  version?: number;
  reason?: string;
  at: number;
}

export const billIdOf = (row: any): string =>
  String(row?.billId || row?.billID || row?.invoiceId || "").trim();

export const billVersionOf = (row: any): number => {
  const v = Number(row?.billVersion);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
};

export const billUpdatedMsOf = (row: any): number => {
  const ms = Number(row?.billUpdatedAt);
  if (Number.isFinite(ms) && ms > 0) return ms;
  const parsed = Date.parse(String(row?.updatedAt || ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Positive when `a` is a newer rewrite of the bill than `b`. */
export function compareBillRows(a: any, b: any): number {
  const byVersion = billVersionOf(a) - billVersionOf(b);
  if (byVersion !== 0) return byVersion;
  return billUpdatedMsOf(a) - billUpdatedMsOf(b);
}

export function makeBillingTombstone(
  scope: string,
  recordId: string,
  opts: { billId?: string; version?: number; reason?: string; at?: number } = {},
): BillingTombstone {
  return {
    id: `TOMB:${scope}:${recordId}`,
    scope,
    recordId: String(recordId),
    billId: opts.billId,
    version: opts.version,
    reason: opts.reason,
    at: opts.at ?? Date.now(),
  };
}

/** Union tombstone lists by id, keeping the strongest (highest version). */
export function mergeBillingTombstones(...lists: any[][]): BillingTombstone[] {
  const byId = new Map<string, BillingTombstone>();
  for (const list of lists) {
    for (const raw of Array.isArray(list) ? list : []) {
      if (!raw || typeof raw !== "object") continue;
      const scope = String(raw.scope || "").trim();
      const recordId = String(raw.recordId || "").trim();
      if (!scope || !recordId) continue;
      const tomb: BillingTombstone = {
        id: String(raw.id || `TOMB:${scope}:${recordId}`),
        scope,
        recordId,
        billId: raw.billId ? String(raw.billId) : undefined,
        version: Number.isFinite(Number(raw.version)) && raw.version != null
          ? Number(raw.version) : undefined,
        reason: raw.reason ? String(raw.reason) : undefined,
        at: Number(raw.at) || 0,
      };
      const prev = byId.get(tomb.id);
      if (!prev) { byId.set(tomb.id, tomb); continue; }
      // A versionless tombstone kills everything — it is the strongest.
      const strength = (t: BillingTombstone) =>
        t.version == null ? Number.POSITIVE_INFINITY : t.version;
      if (strength(tomb) > strength(prev)) byId.set(tomb.id, tomb);
    }
  }
  return Array.from(byId.values());
}

export function readBillingTombstones(): BillingTombstone[] {
  return mergeBillingTombstones(readArray(BILLING_TOMBSTONES_KEY));
}

/** Persist tombstones locally (they sync via the shared store). */
export function recordBillingTombstones(
  tombstones: BillingTombstone[],
): BillingTombstone[] {
  const merged = mergeBillingTombstones(readArray(BILLING_TOMBSTONES_KEY), tombstones);
  try {
    localStorage.setItem(BILLING_TOMBSTONES_KEY, JSON.stringify(merged));
  } catch { /* storage full/blocked: version pruning still protects */ }
  return merged;
}

const tombstoneIndex = (tombstones: BillingTombstone[]) => {
  const index = new Map<string, BillingTombstone>();
  for (const t of tombstones) index.set(`${t.scope}:${t.recordId}`, t);
  return index;
};

export function isRowTombstoned(
  row: any, scope: string, tombstones: BillingTombstone[],
): boolean {
  const index = tombstoneIndex(tombstones);
  const ids = [String(row?.id || ""), billIdOf(row)].filter(Boolean);
  for (const id of ids) {
    const tomb = index.get(`${scope}:${id}`);
    if (tomb && (tomb.version == null || billVersionOf(row) < tomb.version)) {
      return true;
    }
  }
  return false;
}

/**
 * Drop superseded rewrites of a bill. Multi-row stores (serviceEntries)
 * keep every row of the winning (version, updatedAt) rewrite; single-row
 * stores (performance/credit/draft) keep only the winning row. Legacy
 * bills with no version anywhere are left exactly as they are.
 */
export function pruneSupersededBillRows<T extends Record<string, any>>(
  rows: T[], opts: { singlePerBill?: boolean } = {},
): T[] {
  const list = Array.isArray(rows) ? rows : [];
  const winnerByBill = new Map<string, T>();
  for (const row of list) {
    const billId = billIdOf(row) || String(row?.id || "").trim();
    if (!billId) continue;
    const prev = winnerByBill.get(billId);
    if (!prev || compareBillRows(row, prev) > 0) winnerByBill.set(billId, row);
  }
  return list.filter((row) => {
    const billId = billIdOf(row) || String(row?.id || "").trim();
    if (!billId) return true;
    const winner = winnerByBill.get(billId)!;
    if (billVersionOf(winner) === 0 && !opts.singlePerBill) return true;
    if (compareBillRows(row, winner) < 0) return false;
    // Single-row store: exactly one row per bill (the winning rewrite;
    // for legacy duplicates the first row, as dedupeByBillId did).
    if (opts.singlePerBill) return row === winner;
    return true;
  });
}

const MULTI_ROW_BILL_KEYS = ["serviceEntries", "billedServicesData"];
const SINGLE_ROW_BILL_KEYS = [
  "performanceRecords", "smart_akshaya_bills", "savedBillsList",
];

/**
 * Final step of every shared-store merge: apply deletedBillIds, scoped
 * tombstones and bill-version pruning so removed/superseded rows can
 * never resurrect from a stale PC or central snapshot. Returns a new
 * store object; unknown keys pass through untouched.
 */
export function finalizeBillingStore(
  store: Record<string, any[]>,
): Record<string, any[]> {
  const out: Record<string, any[]> = { ...store };
  const tombstones = mergeBillingTombstones(out[BILLING_TOMBSTONES_KEY] || []);
  out[BILLING_TOMBSTONES_KEY] = tombstones;
  const deletedIds = new Set((out.deletedBillIds || []).map(String));
  const index = tombstoneIndex(tombstones);

  for (const key of Object.keys(out)) {
    if (key === "deletedBillIds" || key === BILLING_TOMBSTONES_KEY) continue;
    if (!Array.isArray(out[key])) continue;
    let rows = out[key].filter((row: any) => {
      if (!row || typeof row !== "object") return true;
      const deletedKey = String(
        row?.billId || row?.billID || row?.invoiceId || row?.billNumber || row?.id || "",
      );
      if (deletedIds.has(deletedKey)) return false;
      const ids = [String(row?.id || ""), billIdOf(row)].filter(Boolean);
      for (const id of ids) {
        const tomb = index.get(`${key}:${id}`);
        if (tomb && (tomb.version == null || billVersionOf(row) < tomb.version)) {
          return false;
        }
      }
      return true;
    });
    if (MULTI_ROW_BILL_KEYS.includes(key)) {
      rows = pruneSupersededBillRows(rows);
    } else if (SINGLE_ROW_BILL_KEYS.includes(key)) {
      rows = pruneSupersededBillRows(rows, { singlePerBill: true });
    }
    out[key] = rows;
  }
  return out;
}

/**
 * Union-merge one shared-store array. Same identity: the newer bill
 * rewrite (billVersion/billUpdatedAt) wins regardless of side; otherwise
 * the caller's local/remote preference applies (managedServices rule).
 */
export function mergeBillingArrays(
  remote: any[] = [],
  local: any[] = [],
  key: string,
  opts: { localWins?: boolean } = {},
): any[] {
  if (key === BILLING_TOMBSTONES_KEY) {
    return mergeBillingTombstones(remote, local);
  }
  const identityOf = (item: any): string => {
    const id = item?.id ?? item?.billId ?? item?.staffId;
    if (id !== undefined && id !== null && String(id).trim() !== "") {
      return `id:${String(id)}`;
    }
    if (key === "managedCustomers") {
      return `customer:${String(item?.mobile ?? "").trim()}:${String(item?.name ?? "").trim().toLowerCase()}`;
    }
    if (key === "managedServices") {
      return `service:${String(item?.name ?? "").trim().toLowerCase()}`;
    }
    return `value:${JSON.stringify(item)}`;
  };
  const merged = new Map<string, any>();
  for (const item of Array.isArray(remote) ? remote : []) {
    // Primitive lists (deletedBillIds is string[]) union by value —
    // dropping them would wipe every deletion marker on sync.
    if (item && typeof item === "object") merged.set(identityOf(item), item);
    else if (item != null && String(item) !== "") {
      merged.set(`value:${JSON.stringify(item)}`, item);
    }
  }
  const localWins = opts.localWins !== false;
  for (const item of Array.isArray(local) ? local : []) {
    if (item == null || String(item) === "") continue;
    if (typeof item !== "object") {
      merged.set(`value:${JSON.stringify(item)}`, item);
      continue;
    }
    const identity = identityOf(item);
    const existing = merged.get(identity);
    if (!existing) { merged.set(identity, item); continue; }
    const cmp = compareBillRows(item, existing);
    if (cmp > 0 || (cmp === 0 && localWins)) merged.set(identity, item);
  }
  return Array.from(merged.values());
}

/** Highest billVersion recorded for a bill across the local bill stores. */
export function currentBillVersion(billId: string): number {
  const key = String(billId).trim();
  let version = 0;
  for (const storeKey of [
    "serviceEntries", "performanceRecords", "smart_akshaya_bills", "savedBillsList",
  ]) {
    for (const row of readArray(storeKey)) {
      if (billIdOf(row) === key || String(row?.id || "") === key) {
        version = Math.max(version, billVersionOf(row));
      }
    }
  }
  return version;
}

/**
 * Overpayment guard: cash + gpay must never exceed the payable amount
 * (bill total + previous balance). Returns a staff-readable message,
 * or null when the payment is acceptable.
 */
export function paymentCapError(
  cash: number, gpay: number, payable: number,
): string | null {
  if (!Number.isFinite(Number(cash)) || !Number.isFinite(Number(gpay)) ||
      !Number.isFinite(Number(payable))) {
    return "⚠️ Cash/GPay amount is not valid. Check the amounts and try again.";
  }
  const paid = round2(Number(cash) + Number(gpay));
  const due = round2(Number(payable));
  if (paid <= due + 0.005) return null;
  const extra = round2(paid - due);
  return (
    `⚠️ Cash + GPay (₹${paid.toFixed(2)}) is more than the payable ` +
    `₹${due.toFixed(2)}. Extra ₹${extra.toFixed(2)} — reduce Cash/GPay ` +
    `so the total is ₹${due.toFixed(2)} or less. ` +
    `(കൂടുതൽ തുക അടിക്കാൻ കഴിയില്ല — Cash/GPay കുറയ്ക്കുക.)`
  );
}

/** Old bill state (items + cash/gpay/pending/customer) from serviceEntries. */
export function billStateFromEntries(billId: string) {
  const allEntries = readArray("serviceEntries").filter(
    (e: any) => String(e.billId || e.billID || e.invoiceId || "") === String(billId),
  );
  // Only the winning rewrite counts — never sum old + new rows together.
  const entries = pruneSupersededBillRows(allEntries);
  if (entries.length === 0) return null;
  const sum = (fn: (e: any) => number) => round2(entries.reduce((s, e) => s + fn(e), 0));
  return {
    entries,
    entryIds: entries.map((e: any) => String(e.id || "")).filter(Boolean),
    billVersion: Math.max(0, ...entries.map((e: any) => billVersionOf(e))),
    staffName: String(entries[0].staffName || entries[0].staff || ""),
    dateTime: String(entries[0].dateTime || entries[0].date || ""),
    createdAt: String(entries[0].createdAt || ""),
    customerName: String(entries[0].customerName || entries[0].name || ""),
    mobile: String(entries[0].customerPhone || entries[0].phone || entries[0].mobile || ""),
    items: entries.map((e: any) => ({
      name: e.serviceName || e.service || "Service",
      wallet: e.wallet || e.defaultWallet || "Select Wallet",
      walletChg: Number(e.walletChg ?? e.deptChg ?? e.deptFee ?? 0),
      srvChg: Number(e.srvChg ?? e.srvCharge ?? e.serviceCharge ?? 0),
      qty: Number(e.quantity ?? e.qty ?? 1) || 1,
    })),
    cash: sum((e) => Number(e.cashReceived ?? 0)),
    gpay: sum((e) => Number(e.gpayAmount ?? e.gpay ?? 0)),
    paid: sum((e) => Number(e.receivedAmount ?? e.received ?? 0)),
    pending: sum((e) => Number(e.pendingAmount ?? e.balance ?? 0)),
  };
}

/** Adjust a customer's running totals by a delta (edit/delete/resume). */
export function adjustCustomerTotals(
  name: string, mobile: string,
  delta: { paid: number; cash: number; gpay: number; pending: number },
) {
  const cleanName = String(name || "").trim();
  const cleanMobile = String(mobile || "").trim();
  if (!cleanName || !cleanMobile || cleanName.toLowerCase() === "walk-in") return;
  const customers = readArray("managedCustomers");
  const idx = customers.findIndex(
    (c: any) => String(c.mobile || "").trim() === cleanMobile &&
      String(c.name || "").trim().toLowerCase() === cleanName.toLowerCase(),
  );
  if (idx === -1) return;
  const c = customers[idx];
  c.totalPaid = round2(Math.max(0, Number(c.totalPaid || 0) + delta.paid));
  c.cashPaid = round2(Math.max(0, Number(c.cashPaid || 0) + delta.cash));
  c.gpayPaid = round2(Math.max(0, Number(c.gpayPaid || 0) + delta.gpay));
  c.balance = round2(Math.max(0, Number(c.balance || 0) + delta.pending));
  localStorage.setItem("managedCustomers", JSON.stringify(customers));
}

/**
 * Fully reverse + remove a completed bill everywhere (Billed Services /
 * Credit delete): wallet effects reversed with audit transactions,
 * customer totals reduced, serviceEntries / billedServicesData /
 * performanceRecords / credit ledger rows removed, deletedBillIds marker
 * set so central sync cannot resurrect it. Returns missing wallet names.
 */
export function deleteBillEverywhere(billId: string, staffName: string): string[] {
  const key = String(billId).trim();
  const state = billStateFromEntries(key);
  let missing: string[] = [];
  if (state) {
    const walletNames = readArray("managedWallets").map((w: any) => String(w.name || ""));
    missing = applyWalletEffects(
      walletEffectsForBill(state.items, state.cash, state.gpay, walletNames, -1),
      key, staffName, "Bill deleted — reversal",
    );
    adjustCustomerTotals(state.customerName, state.mobile, {
      paid: -state.paid, cash: -state.cash, gpay: -state.gpay, pending: -state.pending,
    });
  }
  const notThisBill = (row: any) =>
    String(row?.billId || row?.billID || row?.invoiceId || row?.billNumber || row?.id || "") !== key;
  const tombstones: BillingTombstone[] = [];
  for (const storageKey of ["serviceEntries", "billedServicesData", "performanceRecords", "smart_akshaya_bills", "savedBillsList"]) {
    const rows = readArray(storageKey);
    // billedServicesData may hold legacy rows not in serviceEntries; only
    // drop this bill's rows, never overwrite the whole store.
    for (const row of rows) {
      if (!notThisBill(row) && String(row?.id || "")) {
        tombstones.push(makeBillingTombstone(storageKey, String(row.id), {
          billId: key, reason: "bill-deleted",
        }));
      }
    }
    localStorage.setItem(storageKey, JSON.stringify(rows.filter(notThisBill)));
  }
  recordBillingTombstones(tombstones);
  const deleted = Array.from(new Set([...readArray("deletedBillIds").map(String), key]));
  localStorage.setItem("deletedBillIds", JSON.stringify(deleted));
  return missing;
}
