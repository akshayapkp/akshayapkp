/* Quick Hub pure helpers — staff announcements + quick links.
 *
 * Announcements added in Quick Hub appear in the dashboard
 * notification bell (staff messages) and the dashboard notices
 * panel. They used to live only in one browser's localStorage, so
 * an announcement typed on the admin computer never reached staff
 * on other computers. They now sync through their own row in the
 * existing feature_permissions table (same pattern as the homepage
 * row 999998 and credit-access row 999997), with localStorage as
 * the offline cache/fallback. See lib/quick-hub-store.ts.
 *
 * Instinct's auto notices are a separate list (home_notices via
 * /api/notices/update) shown in the same bell — not touched here.
 */

import { settingsCardFeatures, sidebarFeatures } from "./site-features.ts";

export const QUICK_HUB_ROW_ID = 999996;
export const QUICK_HUB_STORAGE_KEY = "__akshaya_quick_hub__";
export const HUB_ANNOUNCEMENTS_LOCAL_KEY = "hub_announcements";
export const HUB_LINKS_LOCAL_KEY = "hub_quick_links";

export interface QuickLink {
  id: number;
  name: string;
  url: string;
  bgColor: string;
  iconName: string;
}

export interface Announcement {
  id: number;
  title: string;
  subtitle?: string;
  content?: string;
  date: string;
  unread: boolean;
  targetAll: boolean;
  selectedStaff: string[];
  /** false = hidden by admin (kept, not shown in bell). Old records: shown. */
  active?: boolean;
  /** Optional last day shown, "YYYY-MM-DD". */
  expiresOn?: string;
}

export interface HubData {
  announcements: Announcement[];
  quickLinks: QuickLink[];
}

export const normalizePersonValue = (value: unknown): string =>
  String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Make a typed quick-link URL safe and openable: internal paths stay,
 * bare domains get https://, only http(s) external links are kept
 * (javascript:/data: etc. are rejected -> null).
 */
export function normalizeQuickLinkUrl(raw: unknown): string | null {
  const url = String(raw ?? "").trim();
  if (!url) return null;
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  if (/^https?:\/\/\S+$/i.test(url)) return url;
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return null; // other schemes
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(url)) return `https://${url}`;
  return null;
}

export function normalizeAnnouncement(raw: unknown): Announcement | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = String(r.title ?? "").trim();
  const id = Number(r.id);
  if (!title || !Number.isFinite(id)) return null;
  const selectedStaff = Array.isArray(r.selectedStaff)
    ? r.selectedStaff.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const ann: Announcement = {
    id,
    title,
    subtitle: String(r.subtitle ?? "").trim() || undefined,
    content: String(r.content ?? "").trim() || undefined,
    date: String(r.date ?? ""),
    unread: r.unread !== false,
    targetAll: r.targetAll !== false,
    selectedStaff,
  };
  if (r.active === false) ann.active = false;
  if (typeof r.expiresOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.expiresOn)) {
    ann.expiresOn = r.expiresOn;
  }
  return ann;
}

export function normalizeQuickLink(raw: unknown): QuickLink | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const name = String(r.name ?? "").trim();
  const url = normalizeQuickLinkUrl(r.url);
  const id = Number(r.id);
  if (!name || !url || !Number.isFinite(id)) return null;
  return {
    id,
    name,
    url,
    bgColor: typeof r.bgColor === "string" && r.bgColor ? r.bgColor : "bg-blue-600",
    iconName: typeof r.iconName === "string" && r.iconName ? r.iconName : "Globe",
  };
}

export function normalizeHubData(raw: unknown): HubData {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const announcements = (Array.isArray(r.announcements) ? r.announcements : [])
    .map(normalizeAnnouncement)
    .filter((a): a is Announcement => a !== null);
  const quickLinks = (Array.isArray(r.quickLinks) ? r.quickLinks : [])
    .map(normalizeQuickLink)
    .filter((l): l is QuickLink => l !== null);
  return { announcements, quickLinks };
}

/** Parse the synced row payload; null when it is not our hub row. */
export function parseHubPayload(payload: unknown): HubData | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  if (p.storageKey !== QUICK_HUB_STORAGE_KEY) return null;
  return normalizeHubData(p.data);
}

export function hubPayload(data: HubData) {
  return {
    storageKey: QUICK_HUB_STORAGE_KEY,
    version: 1,
    data: {
      announcements: data.announcements,
      quickLinks: data.quickLinks,
    },
  };
}

/**
 * Is this announcement shown to this staff member in the bell?
 * userValues = every identity value of the logged-in user (username,
 * name, fullName…) — targeted announcements store staff NAMES, and
 * the old bell compared them only against username, so targeted
 * messages silently never appeared. Matching is normalised.
 */
export function announcementVisibleTo(
  ann: Announcement,
  userValues: string[],
  hiddenIds: number[] = [],
  today = "",
): boolean {
  if (ann.active === false) return false;
  if (hiddenIds.includes(ann.id)) return false;
  if (ann.expiresOn && today && ann.expiresOn < today) return false;
  if (ann.targetAll) return true;
  const mine = new Set(userValues.map(normalizePersonValue).filter(Boolean));
  return ann.selectedStaff.some((s) => mine.has(normalizePersonValue(s)));
}

export function visibleAnnouncements(
  list: Announcement[],
  userValues: string[],
  hiddenIds: number[] = [],
  today = "",
): Announcement[] {
  return list.filter((ann) => announcementVisibleTo(ann, userValues, hiddenIds, today));
}

/** Add a new announcement or replace the edited one (same id). */
export function upsertAnnouncement(list: Announcement[], ann: Announcement): Announcement[] {
  const exists = list.some((a) => a.id === ann.id);
  return exists ? list.map((a) => (a.id === ann.id ? ann : a)) : [ann, ...list];
}

export function upsertQuickLink(list: QuickLink[], link: QuickLink): QuickLink[] {
  const exists = list.some((l) => l.id === link.id);
  return exists ? list.map((l) => (l.id === link.id ? link : l)) : [link, ...list];
}

export interface SiteShortcut {
  label: string;
  path: string;
  icon: string;
  permissionName: string;
}

/**
 * Built-in site shortcuts for Quick Hub, derived from the central
 * registry — when a page moves (QR/Print settings into Settings,
 * Tools hub…), the shortcut follows automatically and can never
 * point at a stale path. Sidebar pages first, then Settings
 * sections that live on their own route.
 */
export function siteShortcuts(): SiteShortcut[] {
  const seen = new Set<string>();
  const out: SiteShortcut[] = [];
  const push = (label: string, path: string, icon: string, permissionName: string) => {
    if (!path.startsWith("/") || seen.has(path)) return;
    seen.add(path);
    out.push({ label, path, icon, permissionName });
  };
  for (const item of sidebarFeatures()) {
    push(item.sidebar!.label, item.sidebar!.path, item.icon, item.permissionName);
  }
  for (const item of settingsCardFeatures()) {
    const action = item.settingsCard!.action;
    if (action.startsWith("route:")) {
      push(item.settingsCard!.title, action.slice("route:".length), item.icon, item.permissionName);
    }
  }
  return out;
}
