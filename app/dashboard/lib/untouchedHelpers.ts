import { supabase } from "@/lib/supabase";

export interface WalletLike {
  id: string;
  name: string;
  currentBalance: number;
  [key: string]: unknown;
}

export const formatINR = (value: unknown): string =>
  `₹${(Number(value) || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

/** WhatsApp Web (centre computer) chat link — never wa.me/app protocol. */
export function whatsappWebUrl(mobile: string): string {
  const digits = String(mobile || "").replace(/\D/g, "").replace(/^0+/, "");
  if (!digits) return "#";
  const normalized =
    digits.length === 10 ? `91${digits}` : digits;
  return `https://web.whatsapp.com/send?phone=${normalized}`;
}

/**
 * Wallets an expense may be paid from: Cash/Bank wallets (name may be
 * "Cash", "BANK", "Cash Wallet", "Bank Account", ...). The old exact-name
 * filter hid renamed wallets, so the list came up empty. If no wallet name
 * matches cash/bank at all, show every wallet rather than an empty list.
 */
export function pickExpenseWallets(all: unknown): WalletLike[] {
  if (!Array.isArray(all)) return [];
  const valid = all.filter(
    (w): w is WalletLike =>
      !!w &&
      typeof w === "object" &&
      typeof (w as WalletLike).name === "string" &&
      (w as WalletLike).name.trim() !== "" &&
      (w as WalletLike).id !== undefined &&
      (w as WalletLike).id !== null
  );
  const cashBank = valid.filter((w) =>
    /cash|bank/i.test(w.name.trim())
  );
  return cashBank.length > 0 ? cashBank : valid;
}

const readLocalWallets = (): WalletLike[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem("managedWallets") || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

/**
 * Expense wallet list. Local cache first; when this computer has no wallets
 * cached yet (new/cleared browser — the "wallet list not coming" case),
 * fall back to the central shared store that Service Entry syncs, and seed
 * the local cache so later saves/deletes update the same records.
 * Read-only towards the centre: never writes the central row.
 */
export async function loadExpenseWallets(): Promise<WalletLike[]> {
  const local = readLocalWallets();
  if (local.length > 0) return pickExpenseWallets(local);
  try {
    const { data, error } = await supabase
      .from("feature_permissions")
      .select("permissions")
      .eq("id", 999999)
      .maybeSingle();
    if (!error) {
      const payload = data?.permissions as any;
      const remote = payload?.data?.managedWallets;
      if (Array.isArray(remote) && remote.length > 0) {
        try {
          localStorage.setItem("managedWallets", JSON.stringify(remote));
          const remoteTx = payload?.data?.walletTransactions;
          if (
            Array.isArray(remoteTx) &&
            !localStorage.getItem("walletTransactions")
          ) {
            localStorage.setItem(
              "walletTransactions",
              JSON.stringify(remoteTx)
            );
          }
        } catch {
          /* cache seeding is best-effort */
        }
        return pickExpenseWallets(remote);
      }
    }
  } catch {
    /* offline / central unavailable: empty list, caller shows guidance */
  }
  return [];
}
