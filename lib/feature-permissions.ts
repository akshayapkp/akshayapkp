/* Feature Permissions catalog + pure helpers.
 *
 * The catalog is DERIVED from the central registry in
 * lib/site-features.ts: registering a new tool / sidebar item /
 * Settings section / floating feature there automatically creates
 * its permission toggle here (round 2 future-proofing). Storage
 * shape is unchanged: one row (id 1) in `feature_permissions`
 * holding an array of { id, featureName, accountantAccess,
 * staffAccess, onlineStaffAccess }. Existing ids and saved values
 * keep their exact meaning; new keys default to each role's
 * previous effective access (registry `defaults`), so nobody loses
 * or gains a surface until admin changes a tick. Admin always has
 * full access and is never stored here.
 */

import { FEATURE_REGISTRY, type SiteFeature } from "./site-features.ts";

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
  icon: string;
}

export const PERMISSION_GROUPS = [
  "Sidebar & Dashboard",
  "Tools",
  "Services",
  "Accounting & Credit",
  "Extra Features",
  "Settings & Admin",
] as const;

/** Build the permission catalog from a feature registry. Exported
 *  so tests can prove a newly registered tool gets its toggle. */
export function buildPermissionCatalog(
  registry: SiteFeature[] = FEATURE_REGISTRY
): PermissionCatalogEntry[] {
  return registry.map((item) => ({
    id: item.id,
    featureName: item.permissionName,
    group: item.group,
    description: item.description,
    icon: item.icon,
    accountantAccess: item.defaults[0],
    staffAccess: item.defaults[1],
    onlineStaffAccess: item.defaults[2],
  }));
}

export const PERMISSION_CATALOG: PermissionCatalogEntry[] =
  buildPermissionCatalog();

export const defaultPermissions = (): PermissionItem[] =>
  PERMISSION_CATALOG.map(
    ({ group: _g, description: _d, icon: _i, ...item }) => ({ ...item })
  );

export const catalogEntry = (featureName: string) =>
  PERMISSION_CATALOG.find(
    (item) => item.featureName.toLowerCase() === featureName.trim().toLowerCase()
  );

export const registryEntry = (permissionName: string) =>
  FEATURE_REGISTRY.find(
    (item) =>
      item.permissionName.toLowerCase() === permissionName.trim().toLowerCase()
  );

/** Merge stored rows onto the catalog: saved values win, missing keys
 *  take their default (previous access). Unknown stored rows are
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
      const { group: _g, description: _d, icon: _i, ...item } = defaultItem;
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

/** A Tools-page tool needs BOTH its own switch and the Tools master
 *  switch. Non-tool features need only their own switch. */
export function canAccessTool(
  permissions: PermissionItem[],
  permissionName: string,
  role: unknown
): boolean {
  if (isAdminRole(role)) return true;
  if (!hasFeatureAccess(permissions, permissionName, role)) return false;
  if (registryEntry(permissionName)?.tool) {
    return hasFeatureAccess(permissions, "Tools", role);
  }
  return true;
}

/** Permission name for a Tools-page card url, or null for staff-added
 *  external links (not gated by Feature Permissions). */
export function toolPermissionForUrl(url: string): string | null {
  const path = String(url || "").split(/[?#]/)[0];
  const hit = FEATURE_REGISTRY.find((item) => item.tool?.url === path);
  return hit ? hit.permissionName : null;
}

/** All-staff credit view + verify. Admin always. Otherwise the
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

/** Gated routes derived from the registry: tool urls, sidebar paths,
 *  Settings-card routes and each feature's extra `routes`. Longest
 *  prefix wins. Public/customer surfaces are never listed here:
 *  Smart Contacts (toggle = sidebar link only), customer homepage,
 *  Smart Scan, customer-form fill links, TV display screen,
 *  attendance scan, Print Station customer page. The dashboard home
 *  always opens as the landing page. */
const ROUTE_PERMISSIONS: Array<[string, string]> = (() => {
  const routes: Array<[string, string]> = [];
  for (const item of FEATURE_REGISTRY) {
    const paths = new Set<string>();
    if (item.tool) paths.add(item.tool.url);
    if (item.sidebar && item.permissionName !== "Smart Contacts" && item.sidebar.path !== "/dashboard")
      paths.add(item.sidebar.path);
    if (item.settingsCard?.action.startsWith("route:"))
      paths.add(item.settingsCard.action.slice("route:".length));
    for (const route of item.routes || []) paths.add(route);
    for (const path of paths) routes.push([path, item.permissionName]);
  }
  return routes;
})();

/** Permission gating a pathname, or null when the page is not gated
 *  (dashboard home landing page, Smart Contacts, public pages). */
export function permissionForPath(pathname: string): string | null {
  const path = String(pathname || "").split(/[?#]/)[0];
  if (path === "/dashboard" || path === "/dashboard/") return null;
  if (path === "/dashboard/smart-contacts" || path.startsWith("/dashboard/smart-contacts/"))
    return null;
  if (path === "/smart-contacts" || path.startsWith("/smart-contacts/")) return null;
  // Public/customer surfaces sharing a prefix with a staff route.
  const PUBLIC_PREFIXES = ["/customer-forms/", "/income-affidavit/customer",
    "/tv", "/smart-scan", "/attendance/scan", "/print-station/customer"];
  if (PUBLIC_PREFIXES.some((p) => path === p || path.startsWith(p + "/"))) return null;
  let best: [string, string] | null = null;
  for (const route of ROUTE_PERMISSIONS) {
    if (path === route[0] || path.startsWith(route[0] + "/")) {
      if (!best || route[0].length > best[0].length) best = route;
    }
  }
  return best ? best[1] : null;
}

/** Feature name to show on the No-access screen for a pathname, or
 *  null when the role may open it. A tool blocked by the Tools
 *  master switch reports "Tools". */
export function deniedFeatureForPath(
  permissions: PermissionItem[],
  pathname: string,
  role: unknown
): string | null {
  if (isAdminRole(role)) return null;
  const feature = permissionForPath(pathname);
  if (!feature) return null;
  if (registryEntry(feature)?.tool && !hasFeatureAccess(permissions, "Tools", role))
    return "Tools";
  return hasFeatureAccess(permissions, feature, role) ? null : feature;
}

/** Every gated route prefix (for the route-coverage guard test). */
export const gatedRoutePrefixes = (): string[] =>
  ROUTE_PERMISSIONS.map(([path]) => path);
