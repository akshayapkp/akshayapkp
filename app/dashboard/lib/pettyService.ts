// Petty Service quick entry (AkshayaHub-style floating "Petty" button).
//
// A petty entry is a REAL bill, created through the same data model as
// Service Entry's handleCompleteBill, just without customer name/mobile:
//   - one serviceEntries row (customerName "Walk-in", no phone)
//   - one performanceRecords bill summary (staff attribution + totals)
//   - wallet effect via billingLedger (Cash -> Cash wallet,
//     Google Pay -> BANK/UPI/GPay wallet), tagged with the billId
// so it tallies in Billed Services, wallet, Transaction History, daily
// totals and Staff Performance exactly like a normal completed bill.
//
// Money treatment: the whole amount is service charge (srvChg), dept fee
// (walletChg) is 0 — petty services have no department fee to deduct.
// That means it counts toward the staff member's service-charge total,
// and therefore toward the existing bonus rule (5% of service charge
// above basic salary). Flagged for Irfan to confirm; change here if
// petty amounts should stay out of bonus.
//
// Central sync mirrors Service Entry: merge local shared storage with the
// latest central snapshot, then save. If the central read fails, nothing
// is pushed (local entry stays, next Service Entry sync carries it).

import { supabase } from "@/lib/supabase";
import { applyWalletEffects, round2, walletEffectsForBill } from "./billingLedger";
import { allocateBillNumber } from "./billNumber";

export const PETTY_SERVICES = ["Photostat", "Print", "Lamination", "PVC"] as const;
export type PettyServiceName = (typeof PETTY_SERVICES)[number];
export type PettyPayment = "cash" | "gpay";

/** Sanity cap: petty is for tiny counter amounts; bigger work belongs in
 *  full Service Entry. Also guards against a stray extra zero. */
export const PETTY_MAX_AMOUNT = 10000;

/** Default amount auto-filled when a service is clicked in the Quick
 *  popup (owner-set 2026-12-30). Staff can still edit/clear the amount
 *  before Finish. */
export const QUICK_SERVICE_AMOUNTS: Record<PettyServiceName, number> = {
  Photostat: 5,
  Print: 10,
  Lamination: 60,
  PVC: 100,
};

/** The 4 amount chips under the amount box. Staff can edit them in the
 *  popup (pencil); saved per computer in localStorage. */
export const DEFAULT_QUICK_AMOUNTS = [5, 10, 20, 50];
const QUICK_AMOUNTS_KEY = "quick_amount_chips_v1";

export function sanitizeQuickAmounts(value: unknown): number[] {
  if (!Array.isArray(value)) return [...DEFAULT_QUICK_AMOUNTS];
  const cleaned = value
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v > 0 && v <= PETTY_MAX_AMOUNT)
    .slice(0, 4);
  return cleaned.length === 4 ? cleaned : [...DEFAULT_QUICK_AMOUNTS];
}

export function loadQuickAmounts(): number[] {
  try {
    return sanitizeQuickAmounts(
      JSON.parse(localStorage.getItem(QUICK_AMOUNTS_KEY) || "null"),
    );
  } catch {
    return [...DEFAULT_QUICK_AMOUNTS];
  }
}

export function saveQuickAmounts(amounts: number[]): number[] {
  const cleaned = sanitizeQuickAmounts(amounts);
  try {
    localStorage.setItem(QUICK_AMOUNTS_KEY, JSON.stringify(cleaned));
  } catch {
    /* storage full/blocked: chips still work for this session */
  }
  return cleaned;
}

export interface PettyEntryResult {
  billId: string;
  displayBillNumber: string;
  service: PettyServiceName;
  amount: number;
  payment: PettyPayment;
  staffName: string;
  walletName: string;
}

const readArray = (key: string): any[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

/** Logged-in staff member, same source Service Entry uses. */
export function currentStaffName(): string {
  try {
    const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
    return String(user?.username || "").trim();
  } catch {
    return "";
  }
}

/**
 * Wallet a petty payment credits. Same matching as billingLedger
 * (gpay -> bank/upi/gpay, cash -> cash) but WITHOUT its first-wallet
 * fallback: if no matching wallet exists we refuse the entry instead of
 * silently crediting the wrong wallet.
 */
export function resolvePettyWallet(
  walletNames: string[],
  payment: PettyPayment,
): string {
  const needles = payment === "gpay" ? ["bank", "upi", "gpay"] : ["cash"];
  return (
    walletNames.find((n) =>
      needles.some((k) => n.toLowerCase().includes(k)),
    ) || ""
  );
}

const createPettyBillId = (): string => {
  const randomPart =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `PETTY-${Date.now()}-${randomPart}`;
};

/**
 * Create one petty entry for the logged-in staff member.
 * Throws Error with a staff-readable message on any validation problem;
 * on throw, nothing is written.
 */
export function createPettyEntry(input: {
  service: PettyServiceName;
  amount: number;
  payment: PettyPayment;
}): PettyEntryResult {
  const service = PETTY_SERVICES.includes(input.service)
    ? input.service
    : null;
  if (!service) throw new Error("Select Photostat, Print, Lamination or PVC.");

  const amount = round2(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Enter an amount above ₹0.");
  }
  if (amount > PETTY_MAX_AMOUNT) {
    throw new Error(
      `Petty amount looks too large (max ₹${PETTY_MAX_AMOUNT.toLocaleString("en-IN")}). Use Service Entry for bigger work.`,
    );
  }

  const staffName = currentStaffName();
  if (!staffName) {
    throw new Error("No staff login found. Please log in again.");
  }

  const walletNames = readArray("managedWallets").map((w: any) =>
    String(w.name || ""),
  );
  if (walletNames.length === 0) {
    throw new Error("No wallets set up yet. Check Wallet Management.");
  }
  const walletName = resolvePettyWallet(walletNames, input.payment);
  if (!walletName) {
    throw new Error(
      input.payment === "gpay"
        ? "No BANK/UPI wallet found for Google Pay. Check Wallet Management."
        : "No Cash wallet found. Check Wallet Management.",
    );
  }

  const billId = createPettyBillId();
  const now = new Date();
  const billDate = now.toLocaleDateString("en-GB");
  const billTimestamp = now.toLocaleString("en-GB");
  const cash = input.payment === "cash" ? amount : 0;
  const gpay = input.payment === "gpay" ? amount : 0;

  // Wallet first (same order as Service Entry): dept fee 0, so the only
  // effect is the cash/gpay credit into the resolved wallet.
  const item = {
    name: service,
    wallet: "Select Wallet",
    walletChg: 0,
    srvChg: amount,
    qty: 1,
  };
  const missing = applyWalletEffects(
    walletEffectsForBill([item], cash, gpay, walletNames, 1),
    billId,
    staffName,
    "Petty Service",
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
    customerName: "Walk-in",
    customerPhone: "",
    serviceName: service,
    quantity: 1,
    wallet: "Select Wallet",
    walletChg: 0,
    srvChg: amount,
    totalAmount: amount,
    receivedAmount: amount,
    cashReceived: cash,
    gpayAmount: gpay,
    pendingAmount: 0,
    staffName,
    status: "completed",
    petty: true,
    source: "Petty Service",
    paymentMode: input.payment === "gpay" ? "Google Pay" : "Cash",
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
    customerName: "Walk-in",
    phone: "",
    totalServices: 1,
    departmentFee: 0,
    serviceCharge: amount,
    totalAmount: amount,
    billTotal: amount,
    balance: 0,
    cashAmount: cash,
    gpayUpiAmount: gpay,
    openingBalance: 0,
    commission: 0,
    loginTime: "",
    logoutTime: "",
    petty: true,
    source: "Petty Service",
  });
  localStorage.setItem("performanceRecords", JSON.stringify(records));

  return { billId, displayBillNumber, service, amount, payment: input.payment, staffName, walletName };
}

/* ------------------------------------------------------------------ */
/* Central sync — same shared-storage row Service Entry pushes to.     */
/* Merge-then-save, never overwrite central with a stale snapshot,     */
/* and never push at all when the central read fails.                  */
/* ------------------------------------------------------------------ */

const CENTRAL_STORAGE_ROW_ID = 999999;
const CENTRAL_STORAGE_VERSION = 1;
const CENTRAL_STORAGE_KEY = "__smart_akshaya_shared_storage__";
const SHARED_STORAGE_KEYS = [
  "managedServices",
  "managedWallets",
  "walletTransactions",
  "managedCustomers",
  "savedBillsList",
  "serviceEntries",
  "smart_akshaya_bills",
  "performanceRecords",
  "billedServicesData",
  "deletedBillIds",
  "billNumberRegistry",
] as const;

const recordIdentity = (item: any, key: string): string => {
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

export async function syncPettyEntryToCentral(): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("feature_permissions")
      .select("id, permissions")
      .eq("id", CENTRAL_STORAGE_ROW_ID)
      .limit(1);
    if (error) return false; // keep local only; never overwrite central blind

    const row = Array.isArray(data) && data.length > 0 ? data[0] : null;
    const payload = row?.permissions as any;
    const remoteStore =
      payload &&
      typeof payload === "object" &&
      (!payload.storageKey || payload.storageKey === CENTRAL_STORAGE_KEY) &&
      payload.data &&
      typeof payload.data === "object"
        ? payload.data
        : {};

    let isAdmin = false;
    try {
      const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
      isAdmin = String(user?.role || "").toLowerCase() === "admin";
    } catch {}

    const merged: Record<string, any[]> = {};
    for (const key of SHARED_STORAGE_KEYS) {
      const remote = Array.isArray(remoteStore[key]) ? remoteStore[key] : [];
      const local = readArray(key);
      const byIdentity = new Map<string, any>();
      for (const item of remote) {
        if (item && typeof item === "object") {
          byIdentity.set(recordIdentity(item, key), item);
        }
      }
      // Services are managed centrally: only Admin's local list wins,
      // mirroring Service Entry's merge rule.
      const localWins = key !== "managedServices" || isAdmin;
      for (const item of local) {
        if (!item || typeof item !== "object") continue;
        const identity = recordIdentity(item, key);
        if (localWins || !byIdentity.has(identity)) {
          byIdentity.set(identity, item);
        }
      }
      merged[key] = Array.from(byIdentity.values());
    }

    const deletedIds = new Set((merged.deletedBillIds || []).map(String));
    if (deletedIds.size) {
      for (const key of SHARED_STORAGE_KEYS) {
        if (key === "deletedBillIds") continue;
        merged[key] = merged[key].filter(
          (item: any) =>
            !deletedIds.has(
              String(
                item?.billId || item?.billID || item?.invoiceId ||
                  item?.billNumber || item?.id || "",
              ),
            ),
        );
      }
    }

    for (const key of SHARED_STORAGE_KEYS) {
      if (key === "managedServices" && merged[key].length === 0) continue;
      localStorage.setItem(key, JSON.stringify(merged[key]));
    }

    const body = {
      permissions: {
        storageKey: CENTRAL_STORAGE_KEY,
        version: CENTRAL_STORAGE_VERSION,
        data: merged,
      },
      updated_at: new Date().toISOString(),
    };
    const { error: updateError } = await supabase
      .from("feature_permissions")
      .update(body)
      .eq("id", CENTRAL_STORAGE_ROW_ID);
    if (!updateError) return true;
    const { error: insertError } = await supabase
      .from("feature_permissions")
      .insert({ id: CENTRAL_STORAGE_ROW_ID, ...body });
    return !insertError;
  } catch {
    return false;
  }
}
