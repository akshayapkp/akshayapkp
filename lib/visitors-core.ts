/* Visitors Count — pure logic (2026-12-31, Irfan approved demo).
 *
 * Privacy: a visitor is stored only as an irreversible daily-rotating
 * hash (server-side, see app/api/visitors) + IST date + page group +
 * device type. No names, no phone numbers, no raw IP/UA.
 * Counting: once per person per IST day per page group; the daily
 * hash rotation means "distinct hashes" = sum of daily unique
 * visitors, which is the honest counter shown as ആകെ സന്ദർശകർ.
 * Staff/dashboard pages are never counted — only the public
 * allowlist below. */

export interface VisitorsSettings {
  /** Master switch for the homepage footer counter. */
  homepageEnabled: boolean;
  showToday: boolean;
  showTotal: boolean;
  showOnline: boolean;
  /** Homepage counter auto-shows only once total reaches this.
   *  0 = show from day one. Default 1,000 so a tiny early count
   *  does not make the site look small (Irfan approved 2026-12-31). */
  threshold: number;
}

export const DEFAULT_VISITORS_SETTINGS: VisitorsSettings = {
  homepageEnabled: true,
  showToday: true,
  showTotal: true,
  showOnline: true,
  threshold: 1000,
};

export function sanitizeVisitorsSettings(raw: unknown): VisitorsSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const bool = (v: unknown, dflt: boolean) => (typeof v === "boolean" ? v : dflt);
  const threshold = Math.floor(Number(r.threshold));
  return {
    homepageEnabled: bool(r.homepageEnabled, DEFAULT_VISITORS_SETTINGS.homepageEnabled),
    showToday: bool(r.showToday, DEFAULT_VISITORS_SETTINGS.showToday),
    showTotal: bool(r.showTotal, DEFAULT_VISITORS_SETTINGS.showTotal),
    showOnline: bool(r.showOnline, DEFAULT_VISITORS_SETTINGS.showOnline),
    threshold: Number.isFinite(threshold) && threshold >= 0
      ? Math.min(threshold, 10_000_000)
      : DEFAULT_VISITORS_SETTINGS.threshold,
  };
}

/** Homepage counter visible to customers? */
export function shouldShowOnHomepage(settings: VisitorsSettings, total: number): boolean {
  if (!settings.homepageEnabled) return false;
  if (!settings.showToday && !settings.showTotal && !settings.showOnline) return false;
  return total >= settings.threshold;
}

export type PageGroup =
  | "homepage"
  | "automation"
  | "smart-contacts"
  | "customer-tools"
  | "customer-forms"
  | "print-station"
  | "other-public";

export const PAGE_GROUP_LABELS: Record<PageGroup, string> = {
  homepage: "Homepage",
  automation: "Automation Tasks",
  "smart-contacts": "Smart Contacts",
  "customer-tools": "Customer Tools",
  "customer-forms": "Customer Forms",
  "print-station": "Print Station (customer)",
  "other-public": "Other public pages",
};

/** Public allowlist. Anything not listed (dashboard, login, every
 *  staff tool) returns null and is never counted. */
export function pageGroupForPath(pathname: string): PageGroup | null {
  const path = String(pathname || "/").split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (path === "/") return "homepage";
  if (path === "/smart-contacts" || path.startsWith("/smart-contacts/")) return "smart-contacts";
  if (path === "/automation" || path.startsWith("/automation/")) return "automation";
  if (path === "/customer-tools" || path.startsWith("/customer-tools/")) return "customer-tools";
  if (path.startsWith("/customer-forms/")) return "customer-forms";
  if (path === "/income-affidavit/customer") return "customer-forms";
  if (path === "/print-station/customer" || path.startsWith("/print-station/customer/")) return "print-station";
  if (path === "/smart-scan" || path.startsWith("/smart-scan/")) return "other-public";
  return null;
}

const BOT_UA = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|whatsapp|telegram|headless|lighthouse|pingdom|uptimerobot|curl|wget|python-requests|go-http|axios|node-fetch/i;

export function isBotUserAgent(ua: string | null | undefined): boolean {
  if (!ua || ua.trim().length < 10) return true;
  return BOT_UA.test(ua);
}

export function deviceType(ua: string | null | undefined): "mobile" | "desktop" {
  return /android|iphone|ipad|ipod|mobile|windows phone/i.test(ua || "") ? "mobile" : "desktop";
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** IST calendar date key (YYYY-MM-DD) for an instant. */
export function istDateKey(date = new Date()): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export interface VisitorRow {
  visitor_hash: string;
  visit_date: string;
  page_group: string;
  device: string;
  last_seen_at: string;
}

export interface VisitorsStats {
  today: number;
  week: number;
  month: number;
  total: number;
  online: number;
  mobilePercent: number;
  /** Page-wise unique visitors, current IST month. */
  pages: { group: PageGroup; label: string; count: number }[];
}

/** Aggregate dummy/real rows. Mirrors the SQL function in the
 *  migration (site_visitors_stats) — keep the two in step. */
export function aggregateStats(rows: VisitorRow[], todayKey: string, now = new Date()): VisitorsStats {
  const weekStart = addDaysKey(todayKey, -6);
  const monthStart = `${todayKey.slice(0, 7)}-01`;
  const onlineSince = now.getTime() - 5 * 60 * 1000;
  const distinct = (pred: (r: VisitorRow) => boolean) =>
    new Set(rows.filter(pred).map((r) => r.visitor_hash)).size;

  const monthRows = rows.filter((r) => r.visit_date >= monthStart && r.visit_date <= todayKey);
  const monthHashes = new Set(monthRows.map((r) => r.visitor_hash));
  const mobileHashes = new Set(
    monthRows.filter((r) => r.device === "mobile").map((r) => r.visitor_hash)
  );

  const pages = (Object.keys(PAGE_GROUP_LABELS) as PageGroup[])
    .map((group) => ({
      group,
      label: PAGE_GROUP_LABELS[group],
      count: new Set(monthRows.filter((r) => r.page_group === group).map((r) => r.visitor_hash)).size,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    today: distinct((r) => r.visit_date === todayKey),
    week: distinct((r) => r.visit_date >= weekStart && r.visit_date <= todayKey),
    month: monthHashes.size,
    total: distinct(() => true),
    online: distinct((r) => new Date(r.last_seen_at).getTime() >= onlineSince),
    mobilePercent: monthHashes.size
      ? Math.round((mobileHashes.size / monthHashes.size) * 100)
      : 0,
    pages,
  };
}

/** "1,234+" style label for the homepage total. */
export function formatPlus(n: number): string {
  return `${Math.max(0, Math.floor(n)).toLocaleString("en-IN")}+`;
}

export function formatCount(n: number): string {
  return Math.max(0, Math.floor(n)).toLocaleString("en-IN");
}
