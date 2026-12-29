/* Feature Permissions catalog + pure helpers (2026-12-29 upgrade).
 *
 * Storage shape is unchanged: one row (id 1) in `feature_permissions`
 * holding an array of { id, featureName, accountantAccess, staffAccess,
 * onlineStaffAccess }. Existing ids 1-25 and their saved values keep
 * their exact meaning. New keys (26+) default to each role's CURRENT
 * effective visibility, so nobody loses or gains a sidebar item until
 * the admin changes a tick:
 *   - Tools & Smart Contacts were hard-coded visible to every staff
 *     role in the sidebar  -> default ON for all three roles.
 *   - Print Station had no permission row, so it was hidden from every
 *     non-admin role (and its Live Jobs API denied them) -> default OFF.
 *   - Credit all-staff view was admin-only in the popup -> default OFF
 *     (an older Credit Details-only accountant toggle is honoured as a
 *     legacy grant, see canViewAllStaffCredits).
 * Admin always has full access and is never stored here.
 */

export interface PermissionItem {
  id: string;
  featureName: string;
  accountantAccess: boolean;
  staffAccess: boolean;
  onlineStaffAccess: boolean;
}

export type RoleAccessKey =
  | "accountantAccess"
  | "staffAccess"
  | "onlineStaffAccess";

export const CREDIT_ALL_STAFF_FEATURE =
  "Credit — View All Staff Credits & Verify";

/** Legacy Credit Details-only accountant toggle (row 999997). */
export const CREDIT_ACCESS_ROW_ID = 999997;
export const CREDIT_ACCESS_KEY = "credit_details_access_settings";

export interface PermissionCatalogEntry extends PermissionItem {
  group: string;
  description: string;
}

const entry = (
  id: string,
  featureName: string,
  group: string,
  description: string,
  accountantAccess: boolean,
  staffAccess: boolean,
  onlineStaffAccess: boolean
): PermissionCatalogEntry => ({
  id,
  featureName,
  group,
  description,
  accountantAccess,
  staffAccess,
  onlineStaffAccess,
});

export const PERMISSION_GROUPS = [
  "Sidebar & Dashboard",
  "Services",
  "Accounting & Credit",
  "Settings & Admin",
] as const;

export const PERMISSION_CATALOG: PermissionCatalogEntry[] = [
  // Sidebar & Dashboard
  entry("1", "Dashboard", "Sidebar & Dashboard", "Dashboard home page in the sidebar. The home page still opens as the landing page even when unticked.", true, true, false),
  entry("26", "Tools", "Sidebar & Dashboard", "Tools (Quick Launch) page and the staff tools opened from it.", true, true, true),
  entry("2", "Application Forms", "Sidebar & Dashboard", "Application Forms page in the sidebar.", true, true, false),
  entry("27", "Smart Contacts", "Sidebar & Dashboard", "Smart Contacts link in the staff sidebar only. The public Smart Contacts page stays open for everyone — this never locks it.", true, true, true),
  entry("15", "Quick Hub", "Sidebar & Dashboard", "Quick Hub page in the sidebar.", true, true, false),
  entry("25", "Notices", "Sidebar & Dashboard", "Notices page opened from the dashboard bell.", true, true, true),
  entry("17", "Latest Billed Entry", "Sidebar & Dashboard", "Latest Billed Entry panel/popup on the dashboard home.", true, true, false),
  // Services
  entry("3", "Service Entry", "Services", "Service Entry (billing) page in the sidebar.", true, true, false),
  entry("4", "Saved Bills", "Services", "Saved Bills page in the sidebar.", true, true, false),
  entry("6", "Work Status", "Services", "Work Status page in the sidebar.", true, true, false),
  entry("18", "App Services", "Services", "App Services page in the sidebar.", false, false, false),
  entry("14", "Customer Details", "Services", "Customer Details page in the sidebar.", true, true, false),
  entry("28", "Print Station", "Services", "Print Station in the sidebar and its Live Jobs. Settings/Drive inside Print Station stay admin-only.", false, false, false),
  entry("24", "TV Advertisement Management", "Services", "TV Advertisement page in the sidebar and TV display management.", false, false, false),
  // Accounting & Credit
  entry("8", "Billed Services", "Accounting & Credit", "Billed Services page in the sidebar.", true, false, false),
  entry("7", "Wallet Management", "Accounting & Credit", "Wallet Management page in the sidebar.", true, false, false),
  entry("9", "Transaction History", "Accounting & Credit", "Transaction History page in the sidebar.", true, false, false),
  entry("10", "Expenses", "Accounting & Credit", "Expenses page in the sidebar.", true, false, false),
  entry("11", "Credit Details", "Accounting & Credit", "Credit Details page in the sidebar. Without the all-staff credit permission below, only own credits are shown.", true, false, false),
  entry("29", CREDIT_ALL_STAFF_FEATURE, "Accounting & Credit", "First-open credit popup and Credit Details show every staff member's credits (with staff names) and Verify / Verify All works for all of them. Off = own credits only. Default off for every role.", false, false, false),
  // Settings & Admin
  entry("5", "Service Management", "Settings & Admin", "Service Management page in the sidebar.", false, false, false),
  entry("12", "Staff Management", "Settings & Admin", "Staff Management (staff accounts and logins) in Settings.", false, false, false),
  entry("13", "Staff Performance", "Settings & Admin", "Staff Performance page in the sidebar.", false, false, false),
  entry("16", "Feature Permissions", "Settings & Admin", "This Feature Permissions page. Saving permissions stays admin-only on the server.", false, false, false),
  entry("19", "Settings", "Settings & Admin", "Settings in the sidebar. The Settings page itself stays admin-only.", false, false, false),
  entry("20", "Customer Homepage", "Settings & Admin", "Customer Homepage settings section. The public homepage itself is never locked by this.", false, false, false),
  entry("21", "Posters & Notices", "Settings & Admin", "Posters & Notices settings section.", false, false, false),
  entry("22", "Service Forms", "Settings & Admin", "Service Forms settings section.", false, false, false),
  entry("23", "Appearance", "Settings & Admin", "Appearance / Theme Studio settings section.", false, false, false),
];

export const defaultPermissions = (): PermissionItem[] =>
  PERMISSION_CATALOG.map(({ group: _g, description: _d, ...item }) => ({ ...item }));

export const catalogEntry = (featureName: string) =>
  PERMISSION_CATALOG.find(
    (item) => item.featureName.toLowerCase() === featureName.trim().toLowerCase()
  );

/** Merge stored rows onto the catalog: saved values win, missing keys
 *  take their default (current visibility). Unknown stored rows are
 *  preserved at the end so nothing saved is ever dropped. */
export function mergePermissions(stored: unknown): PermissionItem[] {
  const rows = Array.isArray(stored) ? (stored as Partial<PermissionItem>[]) : [];
  const merged = PERMISSION_CATALOG.map((defaultItem) => {
    const existing = rows.find(
      (item) =>
        String(item?.featureName || "").trim().toLowerCase() ===
        defaultItem.featureName.toLowerCase()
    );
    if (!existing) {
      const { group: _g, description: _d, ...item } = defaultItem;
      return { ...item };
    }
    return {
      id: String(existing.id || defaultItem.id),
      featureName: defaultItem.featureName,
      accountantAccess: existing.accountantAccess === true,
      staffAccess: existing.staffAccess === true,
      onlineStaffAccess: existing.onlineStaffAccess === true,
    };
  });
  for (const row of rows) {
    const name = String(row?.featureName || "").trim();
    if (name && !catalogEntry(name)) {
      merged.push({
        id: String(row?.id || name),
        featureName: name,
        accountantAccess: row?.accountantAccess === true,
        staffAccess: row?.staffAccess === true,
        onlineStaffAccess: row?.onlineStaffAccess === true,
      });
    }
  }
  return merged;
}

export const isAdminRole = (role: unknown) =>
  String(role || "").trim().toLowerCase() === "admin";

/** Role -> access column, matching the sidebar's existing mapping. */
export function roleAccessKey(role: unknown): RoleAccessKey {
  const value = String(role || "").trim().toLowerCase();
  if (value === "accountant") return "accountantAccess";
  if (value === "online_staff" || value === "online staff" || value === "onlinestaff")
    return "onlineStaffAccess";
  return "staffAccess";
}

export function hasFeatureAccess(
  permissions: PermissionItem[],
  featureName: string,
  role: unknown
): boolean {
  if (isAdminRole(role)) return true;
  const merged = mergePermissions(permissions);
  const item = merged.find(
    (p) => p.featureName.toLowerCase() === featureName.trim().toLowerCase()
  );
  if (!item) return false;
  return item[roleAccessKey(role)] === true;
}

/** All-staff credit view + verify. Admin always. Otherwise the new
 *  Feature Permissions grant, or the older Credit Details accountant
 *  toggle (legacy grant, accountant role only) so an existing grant
 *  is never silently taken away. */
export function canViewAllStaffCredits(
  permissions: PermissionItem[],
  role: unknown,
  legacyAccountantCanViewAll = false
): boolean {
  if (isAdminRole(role)) return true;
  if (hasFeatureAccess(permissions, CREDIT_ALL_STAFF_FEATURE, role)) return true;
  return (
    String(role || "").trim().toLowerCase() === "accountant" &&
    legacyAccountantCanViewAll === true
  );
}

/** Dashboard routes gated by a permission. Longest prefix wins.
 *  Smart Contacts is deliberately absent: its toggle controls only the
 *  staff sidebar link, never the page (public, no login). The customer
 *  homepage is outside the dashboard and never gated. */
const ROUTE_PERMISSIONS: Array<[string, string]> = [
  ["/dashboard/feature-permissions", "Feature Permissions"],
  ["/dashboard/settings/tv-management", "TV Advertisement Management"],
  ["/dashboard/settings", "Settings"],
  ["/dashboard/staff-management", "Staff Management"],
  ["/dashboard/staff-performance", "Staff Performance"],
  ["/dashboard/service-management", "Service Management"],
  ["/dashboard/application-forms", "Application Forms"],
  ["/dashboard/service-entry", "Service Entry"],
  ["/dashboard/billed-services", "Billed Services"],
  ["/dashboard/saved-bills", "Saved Bills"],
  ["/dashboard/work-status", "Work Status"],
  ["/dashboard/app-services", "App Services"],
  ["/dashboard/wallet-management", "Wallet Management"],
  ["/dashboard/transaction-history", "Transaction History"],
  ["/dashboard/expenses", "Expenses"],
  ["/dashboard/credit-details", "Credit Details"],
  ["/dashboard/customer-details", "Customer Details"],
  ["/dashboard/quick-hub", "Quick Hub"],
  ["/dashboard/tv-advertisement-upload", "TV Advertisement Management"],
  ["/dashboard/print-station", "Print Station"],
  ["/dashboard/notices", "Notices"],
  ["/dashboard/tools-hub", "Tools"],
  ["/dashboard/tools", "Tools"],
  ["/dashboard/pdf-editor", "Tools"],
  ["/dashboard/pdf-toolkit", "Tools"],
  ["/dashboard/resume-builder", "Tools"],
  ["/dashboard/status-center", "Tools"],
  ["/dashboard/customer-forms", "Tools"],
  ["/dashboard/affidavit-writer", "Tools"],
  ["/dashboard/attendance-qr", "Settings"],
];

/** Permission gating a pathname, or null when the page is not gated
 *  (dashboard home landing page, Smart Contacts, unknown routes). */
export function permissionForPath(pathname: string): string | null {
  const path = String(pathname || "");
  if (path === "/dashboard" || path === "/dashboard/") return null;
  if (path === "/dashboard/smart-contacts" || path.startsWith("/dashboard/smart-contacts/"))
    return null;
  let best: [string, string] | null = null;
  for (const route of ROUTE_PERMISSIONS) {
    if (path === route[0] || path.startsWith(route[0] + "/")) {
      if (!best || route[0].length > best[0].length) best = route;
    }
  }
  return best ? best[1] : null;
}
