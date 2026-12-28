/*
 * Official Akshaya Kerala service posters for the homepage carousel.
 *
 * Source: the public JSON API behind https://akshaya.kerala.gov.in
 * (https://akshayaapi.kerala.gov.in). The "Akshaya Services" poster
 * carousel on that homepage is fed from the same request set the site
 * itself makes (service-categories, services, districts, localbodies,
 * latest_notifications, news-events, gallery-district,
 * web-translations — seen in the centre's devtools), and the poster
 * artwork lives under /storage/home-services/*.webp. So we read
 * /api/services first and keep the entries whose image is a
 * home-services poster (or that carry a home/featured flag); if that
 * yields too few, we fall back to /api/banners.
 *
 * Server-side only (no CORS issue in the browser), cached for 6 hours
 * in memory + Next fetch cache, short timeout, and any failure returns
 * an empty list with HTTP 200 so the homepage quietly falls back to
 * staff/default posters. A failed fetch is negative-cached for
 * 10 minutes so a down upstream is never hammered.
 *
 * NOTE: reuse permission for the official artwork has not been
 * confirmed with the Akshaya State Project Office / C-DIT yet — this
 * is a local demo until Irfan decides.
 */

export const dynamic = "force-dynamic";

const API_BASE = (process.env.AKSHAYA_OFFICIAL_API_BASE || "https://akshayaapi.kerala.gov.in").replace(/\/+$/, "");
const CACHE_MS = 6 * 60 * 60 * 1000; // 6 hours
const NEGATIVE_CACHE_MS = 10 * 60 * 1000; // 10 minutes after a failure
const FETCH_TIMEOUT_MS = 6000;
const MAX_POSTERS = 14;

export type OfficialPoster = {
  id: string;
  title: string;
  image: string;
  serviceName: string;
  official: true;
};

type CacheEntry = { at: number; source: string; posters: OfficialPoster[] };
let cache: CacheEntry | null = null;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Collect every array-of-objects found in a JSON payload (data, data.items, …). */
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
  // Translations array: [{ language_code: "en", title/name: "…" }, …]
  const translations = record.translations;
  if (Array.isArray(translations)) {
    const rows = translations.map(asRecord).filter(Boolean) as Record<string, unknown>[];
    const english = rows.find((row) => String(row.language_code || row.language || "").toLowerCase().startsWith("en")) || rows[0];
    if (english) {
      const value = textOf(english, keys);
      if (value) return value;
    }
  }
  return "";
}

function imageUrlOf(record: Record<string, unknown>): string {
  const raw = textOf(record, [
    "home_image", "poster_image", "poster", "banner_image", "image_url",
    "image", "thumbnail", "photo", "icon", "file", "path",
  ]);
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/")) return `${API_BASE}${raw}`;
  if (raw.startsWith("storage/")) return `${API_BASE}/${raw}`;
  return `${API_BASE}/storage/${raw.replace(/^\/+/, "")}`;
}

function isActive(record: Record<string, unknown>): boolean {
  const status = record.status ?? record.is_active ?? record.active;
  if (status === undefined || status === null) return true;
  if (typeof status === "boolean") return status;
  const text = String(status).toLowerCase();
  return !["0", "false", "inactive", "disabled", "draft"].includes(text);
}

function isHomeFlagged(record: Record<string, unknown>): boolean {
  return ["is_home", "show_on_home", "home", "is_featured", "featured", "show_in_home"]
    .some((key) => {
      const value = record[key];
      return value === true || value === 1 || String(value).toLowerCase() === "true" || String(value) === "1";
    });
}

function toPoster(record: Record<string, unknown>, index: number): OfficialPoster | null {
  if (!isActive(record)) return null;
  const image = imageUrlOf(record);
  if (!image || !/\.(webp|png|jpe?g|svg)(\?|$)/i.test(image)) return null;
  const title = textOf(record, ["title", "name", "service_name", "heading", "label"]);
  if (!title) return null;
  const id = textOf(record, ["id", "slug"]) || `official-${index}`;
  return {
    id: `official-${id}`,
    title,
    image,
    serviceName: textOf(record, ["service_name", "name", "title"]) || title,
    official: true,
  };
}

function sortValue(record: Record<string, unknown>): number {
  const value = Number(record.sort_order ?? record.order ?? record.priority ?? record.position);
  return Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
}

function extractPosters(payload: unknown, mode: "home-services" | "any"): OfficialPoster[] {
  const seen = new Set<string>();
  const posters: OfficialPoster[] = [];
  for (const list of collectLists(payload)) {
    const rows = [...list].sort((a, b) => sortValue(a) - sortValue(b));
    for (const [index, record] of rows.entries()) {
      const poster = toPoster(record, index);
      if (!poster || seen.has(poster.image)) continue;
      if (mode === "home-services" && !poster.image.includes("home-services") && !isHomeFlagged(record)) continue;
      seen.add(poster.image);
      posters.push(poster);
      if (posters.length >= MAX_POSTERS) return posters;
    }
    // First list that produced posters is the real one; don't merge
    // unrelated nested lists (categories, districts, …) into it.
    if (posters.length) return posters;
  }
  return posters;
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

async function loadOfficialPosters(): Promise<CacheEntry> {
  // 1) The service posters Irfan saw (home-services artwork).
  const services = await fetchJson("/api/services");
  if (services) {
    const posters = extractPosters(services, "home-services");
    if (posters.length >= 3) return { at: Date.now(), source: "services/home-services", posters };
  }
  // 2) Fallback: official hero banners.
  const banners = await fetchJson("/api/banners");
  if (banners) {
    const posters = extractPosters(banners, "any");
    if (posters.length) return { at: Date.now(), source: "banners", posters };
  }
  return { at: Date.now(), source: "unavailable", posters: [] };
}

export async function GET() {
  const now = Date.now();
  const ttl = cache?.posters.length ? CACHE_MS : NEGATIVE_CACHE_MS;
  if (!cache || now - cache.at > ttl) {
    cache = await loadOfficialPosters();
  }
  return Response.json(
    {
      success: cache.posters.length > 0,
      source: cache.source,
      posters: cache.posters,
      fetchedAt: new Date(cache.at).toISOString(),
    },
    {
      headers: {
        // Browsers/CDN may reuse for an hour; the server refreshes the
        // upstream copy at most every 6 hours (10 min after a failure).
        "cache-control": "public, max-age=3600, stale-while-revalidate=21600",
      },
    },
  );
}
