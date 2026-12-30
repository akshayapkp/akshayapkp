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

import {
  settingsCardFeatures,
  sidebarFeatures,
  toolFeatures,
} from "./site-features.ts";
import {
  canAccessTool,
  permissionForPath,
  type PermissionItem,
} from "./feature-permissions.ts";

export const QUICK_HUB_ROW_ID = 999996;
export const QUICK_HUB_STORAGE_KEY = "__akshaya_quick_hub__";
export const HUB_ANNOUNCEMENTS_LOCAL_KEY = "hub_announcements";
export const HUB_LINKS_LOCAL_KEY = "hub_quick_links";
export const HUB_DASHBOARD_CARDS_LOCAL_KEY = "hub_dashboard_cards";
export const HUB_PERSONAL_CARDS_LOCAL_KEY = "hub_personal_dashboard_cards";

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

/**
 * One customizable card in the dashboard top strip (edited in
 * Quick Hub → Dashboard Cards, admin only). `href` is either an
 * internal path ("/dashboard/service-entry") or an external https
 * link (seasonal service sites — opens in a new tab).
 * `permissionName` is the Feature Permissions toggle that gates an
 * internal card; a staff role without it never sees the card.
 * External cards carry no permission and show to every staff login.
 */
export interface DashboardCard {
  id: string;
  label: string;
  sub: string;
  href: string;
  /** Registry icon key, mapped in app/components/feature-icons.tsx. */
  icon: string;
  permissionName?: string;
}

export const MAX_DASHBOARD_CARDS = 12;

/** The strip as it shipped before customization. Used whenever the
 *  synced data has no `dashboardCards` field yet (old payloads and
 *  "Reset to default" in Quick Hub), so nothing changes until admin
 *  actually edits the cards. The Tools count is derived, never stale. */
export const DEFAULT_DASHBOARD_CARDS: DashboardCard[] = [
  { id: "default-service-entry", label: "New Service Entry", sub: "Bill a customer", href: "/dashboard/service-entry", icon: "file-plus", permissionName: "Service Entry" },
  { id: "default-billed-services", label: "Billed Services", sub: "Today's bills", href: "/dashboard/billed-services", icon: "file-spreadsheet", permissionName: "Billed Services" },
  { id: "default-tools", label: "Tools", sub: `All ${toolFeatures().length} tools`, href: "/dashboard/tools-hub", icon: "layout-grid", permissionName: "Tools" },
  { id: "default-print-station", label: "Print Station", sub: "Print jobs", href: "/print-station-admin", icon: "printer", permissionName: "Print Station" },
  { id: "default-portal-websites", label: "Portal Websites", sub: "Govt portals", href: "/portal-websites", icon: "globe", permissionName: "Portal Websites" },
];

export interface HubData {
  announcements: Announcement[];
  quickLinks: QuickLink[];
  /**
   * COMMON dashboard top cards (admin-set, same for everyone).
   * `undefined` = never customized / reset, so
   * DEFAULT_DASHBOARD_CARDS apply. An empty array is a deliberate
   * admin choice (no cards) and must NOT fall back to defaults.
   */
  dashboardCards?: DashboardCard[];
  /**
   * PERSONAL dashboard cards per login (Area 10 personalization):
   * key = normalised username, value = that login's own card list.
   * A personal list replaces the common list for that login only —
   * staff card changes never affect anyone else. Admin chooses in
   * Quick Hub whether an edit is common-for-everyone or own-panel.
   * Stored in the same synced Quick Hub row, so a personal panel
   * follows the login across centre computers. Removing a key
   * returns that login to the common cards.
   */
  personalDashboardCards?: Record<string, DashboardCard[]>;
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

export const isExternalCardHref = (href: string): boolean =>
  /^https:\/\//i.test(String(href || ""));

/**
 * Make a typed dashboard-card destination safe: internal paths stay,
 * external links must be https (bare domains get https://), plain
 * http and every other scheme are rejected -> null. Stricter than
 * quick links because these cards sit on every staff dashboard.
 */
export function normalizeDashboardCardHref(raw: unknown): string | null {
  const url = normalizeQuickLinkUrl(raw);
  if (!url) return null;
  if (url.startsWith("/")) return url;
  return isExternalCardHref(url) ? url : null;
}

export function normalizeDashboardCard(raw: unknown): DashboardCard | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const label = String(r.label ?? "").trim().slice(0, 60);
  const href = normalizeDashboardCardHref(r.href);
  const id = String(r.id ?? "").trim();
  if (!label || !href || !id) return null;
  const card: DashboardCard = {
    id,
    label,
    sub: String(r.sub ?? "").trim().slice(0, 80),
    href,
    icon: typeof r.icon === "string" && r.icon.trim() ? r.icon.trim() : "globe",
  };
  // External cards are never permission-gated; internal cards keep
  // their stored toggle, or derive it from the path so a card added
  // by typing a path is still hidden from roles without access.
  if (!isExternalCardHref(href)) {
    const permissionName =
      (typeof r.permissionName === "string" && r.permissionName.trim()) ||
      permissionForPath(href) ||
      "";
    if (permissionName) card.permissionName = permissionName;
  }
  return card;
}

export function normalizeDashboardCards(raw: unknown): DashboardCard[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: DashboardCard[] = [];
  for (const item of raw) {
    const card = normalizeDashboardCard(item);
    if (!card || seen.has(card.id)) continue;
    seen.add(card.id);
    out.push(card);
    if (out.length >= MAX_DASHBOARD_CARDS) break;
  }
  return out;
}

/** Common cards: admin's list when customized, defaults otherwise. */
export function dashboardCardsOrDefault(data: HubData): DashboardCard[] {
  return data.dashboardCards === undefined
    ? DEFAULT_DASHBOARD_CARDS
    : data.dashboardCards;
}

/** Personal-panel key for a login (username, normalised). */
export const personalCardsKey = (username: unknown): string =>
  String(username ?? "").trim().replace(/\s+/g, " ").toLowerCase();

export type DashboardCardSource = "personal" | "common" | "default";

/**
 * Cards for one login: their personal list when they have one,
 * else the common list, else the original five. This is the single
 * resolution point the dashboard uses (Area 10 integration point —
 * a wider personalization layer should resolve through here).
 */
export function dashboardCardsForUser(
  data: HubData,
  username: unknown,
): { cards: DashboardCard[]; source: DashboardCardSource } {
  const key = personalCardsKey(username);
  const personal = key ? data.personalDashboardCards?.[key] : undefined;
  if (personal !== undefined) return { cards: personal, source: "personal" };
  if (data.dashboardCards !== undefined) {
    return { cards: data.dashboardCards, source: "common" };
  }
  return { cards: DEFAULT_DASHBOARD_CARDS, source: "default" };
}

/** Set (or, with undefined, clear) one login's personal card list. */
export function withPersonalDashboardCards(
  data: HubData,
  username: unknown,
  cards: DashboardCard[] | undefined,
): HubData {
  const key = personalCardsKey(username);
  if (!key) return data;
  const personal = { ...(data.personalDashboardCards ?? {}) };
  if (cards === undefined) delete personal[key];
  else personal[key] = normalizeDashboardCards(cards);
  const next: HubData = { ...data };
  if (Object.keys(personal).length === 0) delete next.personalDashboardCards;
  else next.personalDashboardCards = personal;
  return next;
}

export function normalizePersonalDashboardCards(
  raw: unknown,
): Record<string, DashboardCard[]> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, DashboardCard[]> = {};
  for (const [rawKey, value] of Object.entries(raw as Record<string, unknown>)) {
    const key = personalCardsKey(rawKey).slice(0, 80);
    if (!key || !Array.isArray(value)) continue;
    out[key] = normalizeDashboardCards(value);
    if (Object.keys(out).length >= 60) break;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Cards this role may see. External links show to every staff login;
 * internal cards follow Feature Permissions (including the Tools
 * master switch for tool cards, via canAccessTool). Admin sees all.
 * Internal pages with no permission toggle (Smart Scan, Smart
 * Contacts…) are public/ungated and show to everyone.
 */
export function visibleDashboardCards(
  cards: DashboardCard[],
  permissions: PermissionItem[],
  role: unknown,
): DashboardCard[] {
  return cards.filter((card) => {
    if (isExternalCardHref(card.href)) return true;
    const permissionName = card.permissionName || permissionForPath(card.href);
    if (!permissionName) return true;
    return canAccessTool(permissions, permissionName, role);
  });
}

export function upsertDashboardCard(
  list: DashboardCard[],
  card: DashboardCard,
): DashboardCard[] {
  const exists = list.some((c) => c.id === card.id);
  if (exists) return list.map((c) => (c.id === card.id ? card : c));
  return list.length >= MAX_DASHBOARD_CARDS ? list : [...list, card];
}

/** Move a card one step earlier/later; order is the display order. */
export function moveDashboardCard(
  list: DashboardCard[],
  id: string,
  direction: -1 | 1,
): DashboardCard[] {
  const index = list.findIndex((c) => c.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Drag reorder: place `id` where `targetId` currently sits. */
export function reorderDashboardCard(
  list: DashboardCard[],
  id: string,
  targetId: string,
): DashboardCard[] {
  const from = list.findIndex((c) => c.id === id);
  const to = list.findIndex((c) => c.id === targetId);
  if (from < 0 || to < 0 || from === to) return list;
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/**
 * Reorder the full card list to match a new order of the VISIBLE
 * subset (dashboard drag: cards hidden by Feature Permissions keep
 * their slots, visible cards take each other's slots in new order).
 */
export function reorderVisibleDashboardCards(
  full: DashboardCard[],
  visibleIdsInNewOrder: string[],
): DashboardCard[] {
  const visible = new Set(visibleIdsInNewOrder);
  const byId = new Map(full.map((c) => [c.id, c]));
  const queue = visibleIdsInNewOrder
    .map((id) => byId.get(id))
    .filter((c): c is DashboardCard => !!c);
  let next = 0;
  return full.map((card) => (visible.has(card.id) ? queue[next++] ?? card : card));
}

export function normalizeHubData(raw: unknown): HubData {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const announcements = (Array.isArray(r.announcements) ? r.announcements : [])
    .map(normalizeAnnouncement)
    .filter((a): a is Announcement => a !== null);
  const quickLinks = (Array.isArray(r.quickLinks) ? r.quickLinks : [])
    .map(normalizeQuickLink)
    .filter((l): l is QuickLink => l !== null);
  const data: HubData = { announcements, quickLinks };
  // Preserve "never customized" (field absent) vs "admin removed
  // every card" (empty array) — they render differently.
  if (Array.isArray(r.dashboardCards)) {
    data.dashboardCards = normalizeDashboardCards(r.dashboardCards);
  }
  const personal = normalizePersonalDashboardCards(r.personalDashboardCards);
  if (personal) data.personalDashboardCards = personal;
  return data;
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
      // Omitted while never customized, so old payloads and the
      // default strip keep their exact previous meaning.
      ...(data.dashboardCards === undefined
        ? {}
        : { dashboardCards: data.dashboardCards }),
      ...(data.personalDashboardCards &&
      Object.keys(data.personalDashboardCards).length
        ? { personalDashboardCards: data.personalDashboardCards }
        : {}),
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

export interface DashboardCardTarget {
  label: string;
  sub: string;
  href: string;
  icon: string;
  permissionName?: string;
  group: string;
}

/**
 * Every internal destination a dashboard card can point at, derived
 * from the central registry (sidebar pages, all Tools-page tools,
 * Settings sections with their own route) plus a few staff pages
 * that live outside those lists. A future tool/page registered in
 * lib/site-features.ts appears here automatically. First entry for
 * a path wins, so a tool keeps its tool label/description.
 */
export function dashboardCardTargets(): DashboardCardTarget[] {
  const seen = new Set<string>();
  const out: DashboardCardTarget[] = [];
  const push = (target: DashboardCardTarget) => {
    if (!target.href.startsWith("/") || seen.has(target.href)) return;
    seen.add(target.href);
    out.push(target);
  };
  for (const item of sidebarFeatures()) {
    push({
      label: item.sidebar!.label,
      sub: item.sidebar!.section,
      href: item.sidebar!.path,
      icon: item.icon,
      permissionName: item.permissionName,
      group: "Dashboard pages",
    });
  }
  for (const item of toolFeatures()) {
    push({
      label: item.tool!.name,
      sub: item.tool!.cardDescription,
      href: item.tool!.url,
      icon: item.icon,
      permissionName: item.permissionName,
      group: "Tools",
    });
  }
  for (const item of settingsCardFeatures()) {
    const action = item.settingsCard!.action;
    if (!action.startsWith("route:")) continue;
    push({
      label: item.settingsCard!.title,
      sub: "Settings",
      href: action.slice("route:".length),
      icon: item.icon,
      permissionName: item.permissionName,
      group: "Settings",
    });
  }
  // Staff pages outside the lists above (public ones carry no
  // permission, so their card shows to every staff login).
  push({ label: "Print Station — Live Jobs", sub: "Print jobs", href: "/print-station-admin", icon: "printer", permissionName: "Print Station", group: "More pages" });
  push({ label: "Smart Scan & PDF", sub: "Scan documents to PDF", href: "/smart-scan", icon: "scan-text", group: "More pages" });
  push({ label: "Calculator", sub: "Quick calculations", href: "/calculator", icon: "calculator", permissionName: "Calculator", group: "More pages" });
  push({ label: "Cash Counter", sub: "Count cash quickly", href: "/cash-counter", icon: "banknote", permissionName: "Cash Counter", group: "More pages" });
  push({ label: "Customer Homepage", sub: "What customers see", href: "/", icon: "home", group: "More pages" });
  return out;
}
