// Shared wallet loading for Service Entry, Expenses and Wallet Management.
//
// Root cause of "wallet select not coming" (found 2026-12-30 audit):
// `managedWallets` was only ever seeded by the Wallet Management page.
// Service Entry's central-storage sync wrote an empty array ("[]") into
// localStorage for every shared key, and its loader treated any present
// value as authoritative — so after the first sync on a browser that had
// never opened Wallet Management, the wallet dropdown had zero options
// and no fallback. Expenses had the same no-fallback loader (Cash/BANK
// filter over an empty list). One malformed record without a `name`
// also threw inside the filter and killed the whole list.
//
// Rules here:
// - Parse defensively: drop records without a usable name, never throw.
// - An empty/missing/corrupt list falls back to the centre's default
//   wallets for display, so a select is never empty.
// - Seeding storage with defaults happens only via ensureManagedWallets(),
//   which callers run AFTER central sync, so defaults can never overwrite
//   real balances arriving from another computer.

export interface ManagedWallet {
  id: string;
  name: string;
  openingBalance?: number;
  currentBalance: number;
  lastUpdated?: string;
  [key: string]: unknown;
}

// Same defaults Wallet Management has always seeded (ids/names must match
// so a later Wallet Management open shows the identical list).
export const DEFAULT_MANAGED_WALLETS: ManagedWallet[] = [
  { id: "1", name: "Cash", openingBalance: 0, currentBalance: 0 },
  { id: "2", name: "BANK", openingBalance: 0, currentBalance: 0 },
  { id: "3", name: "Edistrict", openingBalance: 0, currentBalance: 0 },
  { id: "4", name: "CSC", openingBalance: 0, currentBalance: 0 },
];

export function parseManagedWallets(raw: string | null | undefined): ManagedWallet[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const wallets: ManagedWallet[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const name = typeof item.name === "string" ? item.name.trim() : "";
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      wallets.push({
        ...item,
        id: String(item.id ?? name),
        name,
        currentBalance: Number(item.currentBalance) || 0,
      });
    }
    return wallets;
  } catch {
    return [];
  }
}

export interface WalletOptionsFilter {
  /** Service Entry dept-fee wallets exclude Cash (cash is collected separately). */
  excludeCash?: boolean;
  /** Expenses only spend from Cash / BANK. */
  onlyNames?: string[];
}

export function filterWalletOptions(
  wallets: ManagedWallet[],
  filter: WalletOptionsFilter = {},
): ManagedWallet[] {
  let list = wallets;
  if (filter.onlyNames?.length) {
    const allowed = new Set(filter.onlyNames.map((n) => n.trim().toLowerCase()));
    list = list.filter((w) => allowed.has(w.name.trim().toLowerCase()));
  }
  if (filter.excludeCash) {
    list = list.filter((w) => w.name.trim().toLowerCase() !== "cash");
  }
  return list;
}

/**
 * Wallets for a select. Falls back to defaults when storage is
 * empty/missing/corrupt so the list always appears. Display only —
 * does not write storage.
 */
export function loadWalletOptions(filter: WalletOptionsFilter = {}): ManagedWallet[] {
  const stored =
    typeof window !== "undefined"
      ? parseManagedWallets(localStorage.getItem("managedWallets"))
      : [];
  const source = stored.length > 0 ? stored : DEFAULT_MANAGED_WALLETS;
  const options = filterWalletOptions(source, filter);
  // Even if stored wallets exist but none match the filter (e.g. only
  // Edistrict/CSC stored, Expenses needs Cash/BANK), show the defaults
  // for that filter rather than an empty select.
  return options.length > 0
    ? options
    : filterWalletOptions(DEFAULT_MANAGED_WALLETS, filter);
}

/**
 * Seed `managedWallets` with defaults when storage has no usable wallet.
 * Call only after central sync has had its chance to deliver real
 * wallets. Returns the full stored list (never empty).
 */
export function ensureManagedWallets(): ManagedWallet[] {
  if (typeof window === "undefined") return [...DEFAULT_MANAGED_WALLETS];
  const stored = parseManagedWallets(localStorage.getItem("managedWallets"));
  if (stored.length > 0) return stored;
  const seeded = DEFAULT_MANAGED_WALLETS.map((w) => ({ ...w }));
  try {
    localStorage.setItem("managedWallets", JSON.stringify(seeded));
  } catch {
    // Storage full/blocked: still return defaults for display.
  }
  return seeded;
}
