const SHARED_STORAGE_KEYS = new Set([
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
  "deletedWalletIds",
  "deletedExpenseIds",
  "expensesData",
  "staff_attendance_logs",
  "customerApplications",
]);

const identity = (item: unknown): string => {
  if (item === null || typeof item !== "object") return "value:" + JSON.stringify(item);
  const record = item as Record<string, unknown>;
  const id = record.id ?? record.billId ?? record.billID ?? record.invoiceId ?? record.staffId ?? record.applicationNumber;
  if (id !== undefined && id !== null && String(id).trim()) return "id:" + String(id);
  return "value:" + JSON.stringify(item);
};

/**
 * Best-effort cloud sync for legacy pages that use localStorage as their
 * immediate UI cache. Merge the latest cloud snapshot first so a stale browser
 * cannot wipe records created on another device. Local values win for matching
 * IDs; records missing locally are retained (deletions need explicit tombstones).
 */
export async function syncLocalSharedKeys(keys: string[]): Promise<boolean> {
  if (typeof window === "undefined") return false;
  let allSaved = true;

  let remote: Record<string, unknown[]> = {};
  try {
    const response = await fetch("/api/shared-storage", { cache: "no-store" });
    if (response.ok) {
      const result = await response.json();
      remote = result?.records && typeof result.records === "object" ? result.records : {};
    }
  } catch (error) {
    console.warn("Could not read shared cloud data before sync; local data was not uploaded.", error);
    return false;
  }

  const readLocalIds = (key: string) => {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch { return []; }
  };
  const deletedWalletIds = new Set([...(Array.isArray(remote.deletedWalletIds) ? remote.deletedWalletIds : []), ...readLocalIds("deletedWalletIds")].map(String));
  const deletedExpenseIds = new Set([...(Array.isArray(remote.deletedExpenseIds) ? remote.deletedExpenseIds : []), ...readLocalIds("deletedExpenseIds")].map(String));

  for (const key of keys) {
    if (!SHARED_STORAGE_KEYS.has(key)) continue;
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) continue;

      const merged = new Map<string, unknown>();
      const cloudRows = Array.isArray(remote[key]) ? remote[key] : [];
      for (const item of cloudRows) merged.set(identity(item), item);
      for (const item of parsed) merged.set(identity(item), item);
      let mergedRows = Array.from(merged.values());
      if (key === "managedWallets" && deletedWalletIds.size) {
        mergedRows = mergedRows.filter((item: any) => !deletedWalletIds.has(String(item?.id ?? "")));
      }
      if ((key === "expensesData" || key === "walletTransactions") && deletedExpenseIds.size) {
        mergedRows = mergedRows.filter((item: any) => !deletedExpenseIds.has(String(key === "expensesData" ? item?.id ?? "" : item?.expenseId ?? "")));
      }

      const response = await fetch("/api/shared-storage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ records: { [key]: mergedRows } }),
      });
      if (!response.ok) {
        allSaved = false;
        console.warn(`Cloud sync failed for ${key} (HTTP ${response.status}).`);
      }
    } catch (error) {
      allSaved = false;
      console.warn(`Cloud sync failed for ${key}.`, error);
    }
  }

  return allSaved;
}
