/*
 * Latest official Akshaya Kerala notifications for the homepage strip.
 *
 * Same public API as the official posters (see ../official-posters):
 * /api/latest_notifications first, /api/news-events merged in for
 * anything newer. Only items dated within the last 60 days are shown
 * (verified 2026-12-28: the feed is mostly district centre-selection
 * notices, so stale items would just confuse customers; when nothing
 * is fresh the strip hides). Items carry no link field upstream, so
 * none is invented — they render as plain text. Server-side fetch,
 * cached 1 hour (notifications are
 * fresher than posters), 10-minute negative cache, short timeout, and
 * any failure returns an empty list with HTTP 200 so the homepage
 * simply hides the strip. Reuse permission is not yet confirmed —
 * local demo until Irfan decides.
 */

export const dynamic = "force-dynamic";

const API_BASE = (process.env.AKSHAYA_OFFICIAL_API_BASE || "https://akshayaapi.kerala.gov.in").replace(/\/+$/, "");
const SITE_BASE = "https://akshaya.kerala.gov.in";
const CACHE_MS = 60 * 60 * 1000; // 1 hour
const NEGATIVE_CACHE_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6000;
const MAX_ITEMS = 6;
const MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000; // show only the last 60 days

export type OfficialNotification = {
  id: string;
  title: string;
  date: string | null;
  link: string | null;
  kind: "notification" | "news";
};

type CacheEntry = { at: number; items: OfficialNotification[] };
let cache: CacheEntry | null = null;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function collectLists(payload: unknown, depth = 0, out: Record<string, unknown>[][] = []): Record<string, unknown>[][] {
  if (depth > 4) return out;
  if (Array.isArray(payload)) {
    const objects = payload.map(asRecord).filter(Boolean) as Record<string, unknown>[];
    if (objects.length) out.push(objects);
    for (const item of payload) collectLists(item, depth + 1, out);
  } else {
    const record = asRecord(payload);
    if (record) for (const value of Object.values(record)) collectLists(value, depth + 1, out);
  }
  return out;
}

function textOf(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }
  const translations = record.translations;
  if (Array.isArray(translations)) {
    const rows = translations.map(asRecord).filter(Boolean) as Record<string, unknown>[];
    // Malayalam first for our customers, then English.
    const preferred =
      rows.find((row) => String(row.language_code || row.language || "").toLowerCase().startsWith("ml")) ||
      rows.find((row) => String(row.language_code || row.language || "").toLowerCase().startsWith("en")) ||
      rows[0];
    if (preferred) {
      const value = textOf(preferred, keys);
      if (value) return value;
    }
  }
  return "";
}

function linkOf(record: Record<string, unknown>): string | null {
  const raw = textOf(record, ["url", "link", "external_url", "file_url", "file", "pdf", "attachment", "document"]);
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/")) return `${SITE_BASE}${raw}`;
  if (raw.startsWith("storage/")) return `${API_BASE}/${raw}`;
  // Bare filename: most likely an uploaded document on the API host.
  if (/\.(pdf|png|jpe?g|webp)$/i.test(raw)) return `${API_BASE}/storage/${raw}`;
  return `${SITE_BASE}/${raw}`;
}

function dateOf(record: Record<string, unknown>): string | null {
  const raw = textOf(record, ["published_at", "publish_date", "date", "event_date", "created_at", "updated_at"]);
  if (!raw) return null;
  const parsed = new Date(raw.replace(" ", "T"));
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function extractItems(payload: unknown, kind: OfficialNotification["kind"]): OfficialNotification[] {
  for (const list of collectLists(payload)) {
    const items: OfficialNotification[] = [];
    for (const [index, record] of list.entries()) {
      const title = textOf(record, ["title", "heading", "name", "subject", "notification", "description"]);
      if (!title) continue;
      const status = record.status ?? record.is_active;
      if (status !== undefined && status !== null && ["0", "false", "inactive", "draft"].includes(String(status).toLowerCase())) continue;
      items.push({
        id: `${kind}-${textOf(record, ["id", "slug"]) || index}`,
        title: title.length > 220 ? `${title.slice(0, 217)}…` : title,
        date: dateOf(record),
        link: linkOf(record),
        kind,
      });
    }
    if (items.length) return items;
  }
  return [];
}

async function fetchJson(path: string): Promise<unknown | null> {
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      headers: { accept: "application/json", "user-agent": "AKSHAYA-POOKIPARAMB-homepage/1.0" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      next: { revalidate: CACHE_MS / 1000 },
    } as RequestInit);
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

async function loadNotifications(): Promise<CacheEntry> {
  const [notifications, news] = await Promise.all([
    fetchJson("/api/latest_notifications"),
    fetchJson("/api/news-events"),
  ]);
  const seen = new Set<string>();
  const merged = [
    ...(notifications ? extractItems(notifications, "notification") : []),
    ...(news ? extractItems(news, "news") : []),
  ].filter((item) => {
    const key = item.title.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  merged.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const cutoff = Date.now() - MAX_AGE_MS;
  const fresh = merged.filter((item) => item.date && new Date(item.date).getTime() >= cutoff);
  return { at: Date.now(), items: fresh.slice(0, MAX_ITEMS) };
}

export async function GET() {
  const now = Date.now();
  const ttl = cache?.items.length ? CACHE_MS : NEGATIVE_CACHE_MS;
  if (!cache || now - cache.at > ttl) {
    cache = await loadNotifications();
  }
  return Response.json(
    {
      success: cache.items.length > 0,
      notifications: cache.items,
      fetchedAt: new Date(cache.at).toISOString(),
    },
    {
      headers: {
        "cache-control": "public, max-age=900, stale-while-revalidate=3600",
      },
    },
  );
}
