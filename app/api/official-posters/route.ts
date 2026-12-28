/*
 * Official Akshaya Kerala service posters for the homepage carousel.
 *
 * Source: the public JSON API behind https://akshaya.kerala.gov.in
 * (https://akshayaapi.kerala.gov.in). Verified live 2026-12-28:
 * GET /api/services returns { data: [114 items] } in ascending order;
 * exactly 10 items carry a non-null `image` (orders 111-119 and 121)
 * and those ARE the homepage "Akshaya Services" posters (Sabarimala
 * Virtual Queue, Ration Card, Clinical Establishment, EPF, …). The
 * image is a full URL under /storage/services/*.jpg, the name lives in
 * translations[] ({ language_code: "en"|"ml", title }), status is
 * "active", and `order` is an integer. There is no separate posters
 * endpoint and no home-services path in the payload.
 *
 * So: fetch /api/services, keep active rows with an image, sort by
 * `order`, take up to 12. Title prefers the Malayalam translation
 * (the artwork is Malayalam; title is used for alt/aria), while
 * serviceName keeps the English name for apply-button matching.
 * No /api/banners fallback — those are hero banners, not service
 * posters; any failure returns an empty list (HTTP 200) and the
 * homepage falls back to staff/default posters.
 *
 * Server-side only (no browser CORS issue), cached 6 hours in memory
 * + Next fetch cache, short timeout, 10-minute negative cache after a
 * failure so a down upstream is never hammered.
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
const MAX_POSTERS = 12;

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

function stringValue(value: unknown): string {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

/** Name from translations[] for one language ("ml" | "en"), "" if absent. */
function translatedTitle(record: Record<string, unknown>, language: string): string {
  const translations = record.translations;
  if (!Array.isArray(translations)) return "";
  for (const row of translations.map(asRecord).filter(Boolean) as Record<string, unknown>[]) {
    const code = String(row.language_code || row.language || "").toLowerCase();
    if (code.startsWith(language)) {
      const title = stringValue(row.title) || stringValue(row.name);
      if (title) return title;
    }
  }
  return "";
}

function imageUrlOf(record: Record<string, unknown>): string {
  const raw = stringValue(record.image) || stringValue(record.image_url);
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/")) return `${API_BASE}${raw}`;
  if (raw.startsWith("storage/")) return `${API_BASE}/${raw}`;
  return `${API_BASE}/storage/${raw.replace(/^\/+/, "")}`;
}

function isActive(record: Record<string, unknown>): boolean {
  const status = record.status;
  if (status === undefined || status === null) return true;
  if (typeof status === "boolean") return status;
  return String(status).toLowerCase() === "active" || String(status) === "1";
}

function orderValue(record: Record<string, unknown>): number {
  const value = Number(record.order ?? record.sort_order);
  return Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
}

function extractPosters(payload: unknown): OfficialPoster[] {
  const root = asRecord(payload);
  const rows = Array.isArray(payload)
    ? payload
    : Array.isArray(root?.data)
      ? (root.data as unknown[])
      : [];
  const records = (rows.map(asRecord).filter(Boolean) as Record<string, unknown>[])
    .filter((record) => isActive(record) && imageUrlOf(record))
    .sort((a, b) => orderValue(a) - orderValue(b));

  const seen = new Set<string>();
  const posters: OfficialPoster[] = [];
  for (const [index, record] of records.entries()) {
    const image = imageUrlOf(record);
    if (!/\.(webp|png|jpe?g|svg)(\?|$)/i.test(image) || seen.has(image)) continue;
    const english = translatedTitle(record, "en") || stringValue(record.service_name) || stringValue(record.name) || stringValue(record.title);
    const malayalam = translatedTitle(record, "ml");
    const title = malayalam || english;
    if (!title) continue;
    seen.add(image);
    posters.push({
      id: `official-${stringValue(record.id) || (typeof record.id === "number" ? String(record.id) : index)}`,
      title,
      image,
      serviceName: english || title,
      official: true,
    });
    if (posters.length >= MAX_POSTERS) break;
  }
  return posters;
}

async function loadOfficialPosters(): Promise<CacheEntry> {
  try {
    const response = await fetch(`${API_BASE}/api/services`, {
      headers: { accept: "application/json", "user-agent": "AKSHAYA-POOKIPARAMB-homepage/1.0" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      next: { revalidate: CACHE_MS / 1000 },
    } as RequestInit);
    if (!response.ok) return { at: Date.now(), source: "unavailable", posters: [] };
    const posters = extractPosters(await response.json());
    return { at: Date.now(), source: posters.length ? "services" : "unavailable", posters };
  } catch {
    return { at: Date.now(), source: "unavailable", posters: [] };
  }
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
