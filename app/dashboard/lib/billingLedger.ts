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

/** Old bill state (items + cash/gpay/pending/customer) from serviceEntries. */
export function billStateFromEntries(billId: string) {
  const entries = readArray("serviceEntries").filter(
    (e: any) => String(e.billId || e.billID || e.invoiceId || "") === String(billId),
  );
  if (entries.length === 0) return null;
  const sum = (fn: (e: any) => number) => round2(entries.reduce((s, e) => s + fn(e), 0));
  return {
    entries,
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
    customerName: String(entries[0].customerName || entries[0].name || ""),
    mobile: String(entries[0].customerPhone || entries[0].phone || entries[0].mobile || ""),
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
  for (const storageKey of ["serviceEntries", "billedServicesData", "performanceRecords", "smart_akshaya_bills", "savedBillsList"]) {
    const rows = readArray(storageKey);
    // billedServicesData may hold legacy rows not in serviceEntries; only
    // drop this bill's rows, never overwrite the whole store.
    localStorage.setItem(storageKey, JSON.stringify(rows.filter(notThisBill)));
  }
  const deleted = Array.from(new Set([...readArray("deletedBillIds").map(String), key]));
  localStorage.setItem("deletedBillIds", JSON.stringify(deleted));
  return missing;
}
