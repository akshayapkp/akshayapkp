/* Travel Desk -> Service Entry money record (2027-01-01).
 *
 * A booked ticket is a REAL bill, created through the same data
 * model as Service Entry / Petty Service (app/dashboard/lib/
 * pettyService.ts), so it tallies in Billed Services, wallet,
 * Transaction History, daily totals and Staff Performance:
 *   - fare          = department fee (walletChg): pass-through
 *                     money owed to the operator/agent portal. The
 *                     item wallet is "Select Wallet" (petty pattern)
 *                     because the fare is paid out of the agent
 *                     portal wallet, not a site wallet — so no site
 *                     wallet is deducted for it.
 *   - serviceCharge = srvChg: centre income, counts toward the
 *                     staff service-charge total and 5% bonus.
 *   - customer payment (cash / Google Pay) credits the Cash /
 *     BANK-UPI wallet for the full total, same as any bill.
 *   - portalCommission = commission CSC/portal pays the centre
 *     (staff-entered, Irfan 2027-01-01). It goes on the bill row
 *     (portalCommission) and the performance record's existing
 *     `commission` ₹ column (shown/totalled in Staff Performance).
 *     It does NOT touch the customer total, cash/UPI received,
 *     wallet effects, or the 5% bonus (bonus = 5% of service
 *     charge only, reporting.ts). Commission is often known only
 *     after booking, so syncTravelCommission() updates the SAME
 *     bill rows in place (same row ids, newer billUpdatedAt so the
 *     central union-merge keeps the edited row) — never a second
 *     bill, and fare/charge/wallet/customer figures untouched.
 *
 * Idempotent: billId is deterministic (TRAVEL-<reference>). If the
 * bill already exists in serviceEntries, nothing is written again,
 * however many times Booked is clicked or PCs retry.
 */

import {
  applyWalletEffects,
  round2,
  walletEffectsForBill,
} from "@/app/dashboard/lib/billingLedger";
import { allocateBillNumber } from "@/app/dashboard/lib/billNumber";
import { currentStaffName, resolvePettyWallet, syncPettyEntryToCentral } from "@/app/dashboard/lib/pettyService";
import {
  MODE_LABEL,
  applyCommissionToBillRows,
  optionsLabel,
  requestTotal,
  travelBillId,
  type TravelRequest,
} from "@/lib/travel-desk-core";

const readArray = (key: string): any[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export interface TravelEntryResult {
  billId: string;
  displayBillNumber: string;
  alreadyExisted: boolean;
}

/**
 * Create the Service Entry bill for a booked travel request.
 * Throws Error with a staff-readable message on any problem; on
 * throw, nothing is written (wallet checked before any write).
 */
export function createTravelEntry(req: TravelRequest): TravelEntryResult {
  const billId = travelBillId(req.reference);
  const existing = readArray("serviceEntries").find(
    (e: any) => String(e.billId || "") === billId,
  );
  if (existing) {
    // Repeat Booked / bill-check: still sync a commission entered
    // or edited after the bill was created.
    syncTravelCommission(req);
    return {
      billId,
      displayBillNumber: String(existing.displayBillNumber || req.displayBillNumber || ""),
      alreadyExisted: true,
    };
  }

  const staffName = currentStaffName();
  if (!staffName) throw new Error("No staff login found. Please log in again.");

  const fare = round2(req.fare);
  const charge = round2(req.serviceCharge);
  const commission = round2(Math.max(0, Number(req.portalCommission) || 0));
  const total = requestTotal(req);
  if (!(fare > 0)) throw new Error("Ticket fare ഇല്ലാതെ bill ഉണ്ടാക്കാൻ പറ്റില്ല.");

  const walletNames = readArray("managedWallets").map((w: any) => String(w.name || ""));
  if (walletNames.length === 0) {
    throw new Error("No wallets set up yet. Check Wallet Management.");
  }
  const payment = req.paymentMode === "gpay" ? "gpay" : "cash";
  // Refuse rather than credit the wrong wallet (petty rule).
  if (!resolvePettyWallet(walletNames, payment)) {
    throw new Error(
      payment === "gpay"
        ? "No BANK/UPI wallet found for Google Pay. Check Wallet Management."
        : "No Cash wallet found. Check Wallet Management.",
    );
  }

  const serviceName =
    `Travel Desk — ${MODE_LABEL[req.mode]} ${req.fromPlace} → ${req.toPlace} (${req.reference})`;
  const now = new Date();
  const billDate = now.toLocaleDateString("en-GB");
  const billTimestamp = now.toLocaleString("en-GB");
  const cash = payment === "cash" ? total : 0;
  const gpay = payment === "gpay" ? total : 0;

  const item = {
    name: serviceName,
    wallet: "Select Wallet",
    walletChg: fare,
    srvChg: charge,
    qty: 1,
  };
  const missing = applyWalletEffects(
    walletEffectsForBill([item], cash, gpay, walletNames, 1),
    billId,
    staffName,
    "Travel Desk",
  );
  if (missing.length > 0) {
    throw new Error(
      `Wallet not found, amount not moved: ${[...new Set(missing)].join(", ")}. Check Wallet Management.`,
    );
  }

  const displayBillNumber = allocateBillNumber(billId, now.getTime());
  const entries = readArray("serviceEntries").filter(
    (e: any) => String(e.billId || "") !== billId,
  );
  entries.unshift({
    id: "SE-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8),
    billId,
    displayBillNumber,
    createdAt: now.toISOString(),
    dateTime: billTimestamp,
    customerName: req.customerName,
    customerPhone: req.mobile,
    serviceName,
    quantity: 1,
    wallet: "Select Wallet",
    walletChg: fare,
    srvChg: charge,
    totalAmount: total,
    receivedAmount: total,
    cashReceived: cash,
    gpayAmount: gpay,
    pendingAmount: 0,
    staffName,
    status: "completed",
    billVersion: 1,
    billUpdatedAt: now.getTime(),
    travelDesk: true,
    source: "Travel Desk",
    paymentMode: payment === "gpay" ? "Google Pay" : "Cash",
    portalCommission: commission,
    travelReference: req.reference,
    travelPnr: req.pnr,
    travelOptions: optionsLabel(req),
  });
  localStorage.setItem("serviceEntries", JSON.stringify(entries));

  const records = readArray("performanceRecords").filter(
    (r: any) => String(r?.billId || "") !== billId,
  );
  records.unshift({
    id: "PERF-" + billId,
    billId,
    displayBillNumber,
    date: billDate,
    timestamp: now.toISOString(),
    staffName,
    customerName: req.customerName,
    phone: req.mobile,
    totalServices: 1,
    departmentFee: fare,
    serviceCharge: charge,
    totalAmount: total,
    billTotal: total,
    balance: 0,
    cashAmount: cash,
    gpayUpiAmount: gpay,
    openingBalance: 0,
    commission,
    loginTime: "",
    logoutTime: "",
    billVersion: 1,
    billUpdatedAt: now.getTime(),
    travelDesk: true,
    source: "Travel Desk",
  });
  localStorage.setItem("performanceRecords", JSON.stringify(records));

  return { billId, displayBillNumber, alreadyExisted: false };
}

export interface TravelCommissionSyncResult {
  /** Bill rows found on this PC (serviceEntries / performanceRecords). */
  found: boolean;
  /** True when a stored value actually changed. */
  changed: boolean;
}

/**
 * Sync the staff-entered portal commission onto the EXISTING bill
 * (edit-after-booked). Updates the same rows in place — same row
 * ids, billVersion unchanged, billUpdatedAt bumped so the central
 * union-merge prefers the edited row (compareBillRows). Fare,
 * service charge, cash/UPI, wallet and customer figures are never
 * touched, and no second bill is created. Idempotent: saving the
 * same commission again writes nothing.
 *
 * Honest limit: if the bill rows are not in this PC's local store
 * (booked on another PC and central sync has not brought them
 * here), found=false and nothing is written — the commission is
 * still saved on the travel request server-side, and re-saving it
 * from a PC that holds the bill syncs it.
 */
export function syncTravelCommission(
  req: Pick<TravelRequest, "reference" | "portalCommission">,
): TravelCommissionSyncResult {
  const outcome = applyCommissionToBillRows(
    readArray("serviceEntries"),
    readArray("performanceRecords"),
    req.reference,
    Number(req.portalCommission) || 0,
    Date.now(),
  );
  if (outcome.changed) {
    localStorage.setItem("serviceEntries", JSON.stringify(outcome.entries));
    localStorage.setItem("performanceRecords", JSON.stringify(outcome.records));
  }
  return { found: outcome.found, changed: outcome.changed };
}

/** Central sync — the same merge-then-save shared-store sync Petty
 *  Service uses; never pushes blind when the central read fails. */
export const syncTravelEntryToCentral = syncPettyEntryToCentral;
