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
 * Agent commission from the portal is NOT recorded here (it is not
 * known at booking time and differs per portal) — see the merge
 * note in the branch report.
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
    commission: 0,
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

/** Central sync — the same merge-then-save shared-store sync Petty
 *  Service uses; never pushes blind when the central read fails. */
export const syncTravelEntryToCentral = syncPettyEntryToCentral;
