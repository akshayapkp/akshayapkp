/**
 * Per-login personalization (Irfan, 2026-12-30 — Area 10).
 *
 * Rule N: any layout / alignment / favourite / customization a STAFF
 * member makes changes ONLY their own login/panel, never everyone's.
 * ADMIN can make common changes for all, and admin also has an
 * own-panel-only option.
 *
 * Storage: one row per login in the existing akshaya_shared_records
 * table (storage_key "user-preferences", record_id = normalized
 * username), plus one "__common__" row holding the admin common
 * defaults. No migration. Identity always comes from the server
 * session (lib/resume-auth.ts) — never from the client.
 *
 * Resolution for a scoped key: the login's own value wins; if the
 * login has none, the admin common value applies; otherwise the
 * built-in default. Personal-only keys never read the common row.
 *
 * This module is pure (no DB, no DOM) so scripts/test-user-preferences.mjs
 * can exercise the scoping rules with dummy logins.
 */

import {
  sanitizeQuickServices,
  type QuickServicesPref,
} from "./quick-services.ts";

export type { QuickServicesPref };

export type PrefScope = "own" | "common";

export const USER_PREFS_STORAGE_KEY = "user-preferences";
export const COMMON_RECORD_ID = "__common__";

/** Preference keys. Add new customize spots here — nothing else to register. */
export const PREF_KEYS = [
  "resumeTemplateStars", // personal: starred CV models, starred first
  "toolsLayout", // scoped: Tools page card order
  "toolsFavourites", // personal: Tools page starred tools (own login only)
  "dashboardCards", // scoped: dashboard quick-action cards order/hidden
  "dashboardFavouriteTools", // scoped: dashboard quick-box favourite tools, ordered (Area 4)
  "dashboardSectionOrder", // scoped: dashboard section order/hidden (Area 4)
  "applicationFormFavourites", // personal: starred forms + view mode
  "portalFavourites", // personal: starred portal websites
  "themeMode", // personal: dark/light + animation on/off
  "sidebar", // personal: dashboard sidebar expanded/collapsed
  "appearanceStaff", // personal override of the common staff theme
  "serviceEntryTheme", // scoped: Service Entry colour theme
  "mascotBuddy", // scoped: Mascot Buddy own-panel on/off, size, frequency, water
  "quickServices", // personal: Quick options (name+amount list + chips), own login only — never common, admin edits only their own too (Irfan 2026-12-31)
  "welcome2027Seen", // personal: Welcome 2027 first-login greeting dismissed (once per login, all computers)
] as const;

export type PrefKey = (typeof PREF_KEYS)[number];

/** Keys where an admin common default exists under the personal override. */
export const SCOPED_KEYS: ReadonlySet<PrefKey> = new Set([
  "mascotBuddy",
  "serviceEntryTheme",
  "toolsLayout",
  "dashboardCards",
  "dashboardFavouriteTools",
  "dashboardSectionOrder",
]);

export function isPrefKey(value: unknown): value is PrefKey {
  return typeof value === "string" && (PREF_KEYS as readonly string[]).includes(value);
}

export function isAdminRole(role: unknown): boolean {
  return String(role ?? "").trim().toLowerCase() === "admin";
}

/**
 * Who may write which scope. Staff: own panel only — a staff write to
 * "common" is always refused server-side. Admin: own or common.
 * Personal-only keys have no common row at all.
 */
export function canWriteScope(role: unknown, key: PrefKey, scope: PrefScope): boolean {
  if (scope === "own") return true;
  return isAdminRole(role) && SCOPED_KEYS.has(key);
}

/** Row id for a login. Usernames are matched case-insensitively. */
export function recordIdForUsername(username: string): string {
  return String(username ?? "").trim().toLowerCase();
}

export type PrefBag = Partial<Record<PrefKey, unknown>>;

/** Effective value: own override wins over the admin common default. */
export function resolvePreference(
  key: PrefKey,
  own: PrefBag | null | undefined,
  common: PrefBag | null | undefined
): unknown {
  if (own && own[key] !== undefined && own[key] !== null) return own[key];
  if (SCOPED_KEYS.has(key) && common && common[key] !== undefined && common[key] !== null) {
    return common[key];
  }
  return undefined;
}

/** Which layer the effective value came from (for "using common default" hints). */
export function preferenceSource(
  key: PrefKey,
  own: PrefBag | null | undefined,
  common: PrefBag | null | undefined
): "own" | "common" | "default" {
  if (own && own[key] !== undefined && own[key] !== null) return "own";
  if (SCOPED_KEYS.has(key) && common && common[key] !== undefined && common[key] !== null) {
    return "common";
  }
  return "default";
}

/* ------------------------------------------------------------------ */
/* Value shapes + sanitizers (server validates every write)            */
/* ------------------------------------------------------------------ */

export interface ResumeTemplateStars {
  /** Starred template ids in star order (first starred first). */
  starred: string[];
}

export interface ToolsFavourites {
  /** Starred tool urls on the Tools page, own login only. */
  urls: string[];
}

export interface ToolsLayout {
  /** Saved Tools-page order, same item shape the page already saves. */
  order: Array<Record<string, unknown>>;
}

export interface DashboardCards {
  /** Quick-action hrefs in display order. */
  order: string[];
  /** Quick-action hrefs hidden from the strip. */
  hidden: string[];
}

/**
 * Area 4 integration (dashboard quick boxes): the staff member's
 * favourite tools shown in the dashboard quick boxes, in display
 * order (drag-rearrange writes this list). `tools` holds tool hrefs
 * (e.g. "/resume-builder") in order; identity is the href so the
 * list survives catalogue renames. Scoped: staff own panel only,
 * admin common default vs own-only, personal override wins.
 */
export interface DashboardFavouriteTools {
  tools: string[];
}

/**
 * Area 4 integration: dashboard section order. `order` holds section
 * ids (Area 4 defines the ids, e.g. "quick-boxes", "stats",
 * "analysis", "wallets", "services") in display order; `hidden`
 * holds section ids the login hid. Unknown ids are dropped by
 * applyDashboardCards()-style resolution on the Area 4 side; new
 * sections append in built-in order. Scoped like the cards.
 */
export interface DashboardSectionOrder {
  order: string[];
  hidden: string[];
}

export interface ApplicationFormFavourites {
  starredIds: string[];
  viewMode: "grid" | "list";
}

export interface PortalFavourites {
  ids: string[];
}

export interface ThemeMode {
  mode: "dark" | "light";
  animation: "on" | "off";
}

export interface ServiceEntryTheme {
  theme: "royal" | "slate" | "green" | "blue" | "purple" | "amber" | "rose";
}

export interface SidebarPref {
  pinned: boolean;
}

/** Welcome 2027 one-time greeting (lib/welcome-2027.ts). Personal-only. */
export interface Welcome2027Seen {
  seen: true;
  seenAt?: string;
}

const MAX_IDS = 200;
const MAX_ORDER_ITEMS = 120;

function cleanIdList(value: unknown, max = MAX_IDS): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    const id = String(item ?? "").trim().slice(0, 200);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= max) break;
  }
  return out;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Validate + normalize a value for a key. Returns the clean value, or
 * null when the value is unusable (caller rejects the write). A null
 * input means "clear this preference" and is handled by the caller.
 */
export function sanitizePreference(key: PrefKey, value: unknown): unknown {
  const r = asRecord(value);
  switch (key) {
    case "resumeTemplateStars":
      return { starred: cleanIdList(r.starred, 60) } satisfies ResumeTemplateStars;
    case "toolsFavourites":
      return { urls: cleanIdList(r.urls, 60) } satisfies ToolsFavourites;
    case "toolsLayout": {
      if (!Array.isArray(r.order)) return null;
      const order = r.order
        .filter((item) => item && typeof item === "object")
        .slice(0, MAX_ORDER_ITEMS)
        .map((item) => {
          const o = item as Record<string, unknown>;
          // Keep only the fields the Tools page renders/saves.
          return {
            id: typeof o.id === "number" || typeof o.id === "string" ? o.id : "",
            name: String(o.name ?? "").slice(0, 120),
            url: String(o.url ?? "").slice(0, 500),
            bgColor: String(o.bgColor ?? "").slice(0, 120),
            isInternal: o.isInternal !== false,
            ...(typeof o.addedOn === "string" ? { addedOn: o.addedOn.slice(0, 10) } : {}),
          };
        })
        .filter((item) => item.url);
      return { order } satisfies ToolsLayout;
    }
    case "dashboardCards":
      return {
        order: cleanIdList(r.order, 40),
        hidden: cleanIdList(r.hidden, 40),
      } satisfies DashboardCards;
    case "dashboardFavouriteTools":
      return { tools: cleanIdList(r.tools, 40) } satisfies DashboardFavouriteTools;
    case "dashboardSectionOrder":
      return {
        order: cleanIdList(r.order, 40),
        hidden: cleanIdList(r.hidden, 40),
      } satisfies DashboardSectionOrder;
    case "applicationFormFavourites":
      return {
        starredIds: cleanIdList(r.starredIds),
        viewMode: r.viewMode === "list" ? "list" : "grid",
      } satisfies ApplicationFormFavourites;
    case "portalFavourites":
      return { ids: cleanIdList(r.ids) } satisfies PortalFavourites;
    case "themeMode":
      return {
        mode: r.mode === "dark" ? "dark" : "light",
        animation: r.animation === "off" ? "off" : "on",
      } satisfies ThemeMode;
    case "serviceEntryTheme": {
      const theme = String(r.theme ?? "");
      if (!["royal","slate","green","blue","purple","amber","rose"].includes(theme)) return null;
      return { theme: theme as ServiceEntryTheme["theme"] } satisfies ServiceEntryTheme;
    }
    case "sidebar":
      return { pinned: r.pinned !== false } satisfies SidebarPref;
    case "welcome2027Seen": {
      if (r.seen !== true) return null;
      const seenAt = typeof r.seenAt === "string" ? r.seenAt.slice(0, 40) : undefined;
      return { seen: true, ...(seenAt ? { seenAt } : {}) } satisfies Welcome2027Seen;
    }
    case "quickServices":
      // Personal-only (not in SCOPED_KEYS): no common row exists, so
      // even admin can only change their own Quick list.
      return sanitizeQuickServices(value);
    case "mascotBuddy": {
      // MascotPersonalPref (lib/mascot-buddy.ts). Validated inline so
      // this module stays import-free for the dummy-data tests.
      const out: Record<string, unknown> = {};
      if (typeof r.enabled === "boolean") out.enabled = r.enabled;
      if (["small", "normal", "large"].includes(String(r.size))) out.size = r.size;
      if (["low", "normal", "high"].includes(String(r.frequency))) out.frequency = r.frequency;
      if ([0, 30, 60].includes(r.waterInterval as number)) out.waterInterval = r.waterInterval;
      if (typeof r.smartComments === "boolean") out.smartComments = r.smartComments;
      const character = String(r.character ?? "");
      if (
        character === "mixed" ||
        ["chechi3d","aadhaar3d","akku3d","police3d","doctor3d","kseb3d","farmer3d","student3d","postman3d","firefighter3d","nurse3d","naadan3d"].includes(character)
      ) out.character = character;
      return Object.keys(out).length ? out : null;
    }
    case "appearanceStaff": {
      // A staff SurfaceSelection (lib/appearance-themes.ts). Kept loose
      // here; normalizeAppearance() validates it fully on read.
      const template = String(r.template ?? "").trim().slice(0, 80);
      if (!template) return null;
      const animation = ["off", "soft", "full"].includes(String(r.animation))
        ? String(r.animation)
        : "full";
      const custom = asRecord(r.custom);
      const colour = (v: unknown) =>
        typeof v === "string" && /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : undefined;
      const primary = colour(custom.primary);
      const accent = colour(custom.accent);
      const background = colour(custom.background);
      const accentVariant =
        typeof r.accentVariant === "string" &&
        /^[a-z0-9][a-z0-9-]{0,31}$/.test(r.accentVariant)
          ? r.accentVariant
          : undefined;
      return {
        template,
        animation,
        ...(accentVariant ? { accentVariant } : {}),
        ...(primary && accent && background
          ? { custom: { primary, accent, background } }
          : {}),
      };
    }
    default:
      return null;
  }
}

/** Keep only known keys with sanitized values from a stored payload. */
export function prefsFromPayload(payload: unknown): PrefBag {
  const r = asRecord(payload);
  const prefs = asRecord(r.prefs ?? r);
  const out: PrefBag = {};
  for (const key of PREF_KEYS) {
    if (prefs[key] === undefined || prefs[key] === null) continue;
    const clean = sanitizePreference(key, prefs[key]);
    if (clean !== null) out[key] = clean;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Ordering helpers                                                    */
/* ------------------------------------------------------------------ */

/**
 * Rule M: starred templates come to the TOP of the list, in star
 * order; everything else keeps its original order below.
 */
export function starredFirst<T extends { id: string }>(
  items: T[],
  starredIds: string[]
): T[] {
  const rank = new Map(starredIds.map((id, index) => [id, index]));
  const starred = items
    .filter((item) => rank.has(item.id))
    .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  const rest = items.filter((item) => !rank.has(item.id));
  return [...starred, ...rest];
}

/** Toggle one id in a starred list (star appends, unstar removes). */
export function toggleStarred(starredIds: string[], id: string): string[] {
  return starredIds.includes(id)
    ? starredIds.filter((x) => x !== id)
    : [...starredIds, id];
}

/**
 * Generic ordered-list resolution for Area 4 (favourite tools,
 * section order): saved order first (unknown ids dropped), items not
 * in the saved order appended in built-in order, hidden removed.
 * With `onlySaved` (favourite tools), items not in the saved list are
 * NOT appended — the saved list is the whole selection.
 */
export function applyOrderedIds<T>(
  items: T[],
  idOf: (item: T) => string,
  order: string[] | undefined,
  options: { hidden?: string[]; onlySaved?: boolean } = {}
): T[] {
  if (!order) return options.hidden?.length
    ? items.filter((item) => !options.hidden!.includes(idOf(item)))
    : items;
  const byId = new Map(items.map((item) => [idOf(item), item]));
  const hidden = new Set(options.hidden ?? []);
  const out: T[] = [];
  for (const id of order) {
    const item = byId.get(id);
    if (item && !hidden.has(id) && !out.includes(item)) out.push(item);
  }
  if (!options.onlySaved) {
    for (const item of items) {
      if (!hidden.has(idOf(item)) && !out.includes(item)) out.push(item);
    }
  }
  return out;
}

/**
 * Apply a DashboardCards preference to the built-in quick actions:
 * saved order first (unknown hrefs dropped), new actions appended in
 * built-in order, hidden ones removed. No preference = built-in list.
 */
export function applyDashboardCards<T extends { href: string }>(
  actions: T[],
  pref: DashboardCards | undefined
): T[] {
  if (!pref) return actions;
  const byHref = new Map(actions.map((a) => [a.href, a]));
  const hidden = new Set(pref.hidden);
  const ordered: T[] = [];
  for (const href of pref.order) {
    const action = byHref.get(href);
    if (action && !hidden.has(href) && !ordered.includes(action)) ordered.push(action);
  }
  for (const action of actions) {
    if (!hidden.has(action.href) && !ordered.includes(action)) ordered.push(action);
  }
  return ordered;
}
