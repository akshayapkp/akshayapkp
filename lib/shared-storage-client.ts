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
  "expensesData",
  "staff_attendance_logs",
  "customerApplications",
  "role_feature_permissions",
]);

/**
 * Best-effort cloud sync for legacy pages that still use localStorage as their
 * immediate UI cache. The server API is authenticated and writes to
 * akshaya_shared_records; local UI actions are not blocked by transient sync
 * failures.
 */
export async function syncLocalSharedKeys(keys: string[]): Promise<boolean> {
  if (typeof window === "undefined") return false;
  let allSaved = true;

  for (const key of keys) {
    if (!SHARED_STORAGE_KEYS.has(key)) continue;
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) continue;

      const response = await fetch("/api/shared-storage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ records: { [key]: parsed } }),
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
