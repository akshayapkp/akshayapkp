import {
  activeFestivalFrom,
  buildDatedFestivals,
  parseIcs,
  type ActiveFestival,
  type CalendarEvent,
} from "./festivals";

/**
 * Server-side festival calendar feeds (automatic, no manual dates).
 *
 * Primary : Malayalam Calendar all-festivals iCal (calendar.armid.in) —
 *           verified 2026-12-27: covers New Year, Eid ul-Fitr, Vishu,
 *           Bakrid, Atham/Thiruvonam, Deepavali, Christmas; events
 *           2025-2036; feed refresh TTL 1 day.
 * Secondary: Office Holidays Kerala iCal — follows the Kerala gazette
 *           (Id-ul-Fitr, Vishu, Id-ul-Ad'ha, Thiruvonam, Deepavali,
 *           Christmas; no New Year's Day, covered by primary/fixed).
 *
 * Fetches are cached by Next.js for a week (revalidate) plus a small
 * in-memory cache, time out after 4s, and never throw: on any failure
 * the built-in fallback snapshot in festivals.ts is used instead.
 */

const FEEDS = [
  { name: "calendar.armid.in", url: "https://calendar.armid.in/ics/en/all.ics" },
  { name: "officeholidays.com/kerala", url: "https://www.officeholidays.com/ics/india/kerala" },
] as const;

const WEEK_SECONDS = 7 * 24 * 60 * 60;

let memoryCache: { at: number; sources: { name: string; events: CalendarEvent[] }[] } | null = null;

async function fetchFeed(url: string): Promise<CalendarEvent[]> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(4000),
    next: { revalidate: WEEK_SECONDS },
    headers: { "user-agent": "AKSHAYA-POOKIPARAMB festival-theme (+https://akshayapkp.vercel.app)" },
  } as RequestInit);
  if (!res.ok) throw new Error(`feed ${res.status}`);
  const text = await res.text();
  if (!text.includes("BEGIN:VCALENDAR")) throw new Error("not iCal");
  return parseIcs(text);
}

export async function getFestivalSources(): Promise<
  { name: string; events: CalendarEvent[] }[]
> {
  if (memoryCache && Date.now() - memoryCache.at < WEEK_SECONDS * 1000) {
    return memoryCache.sources;
  }
  const settled = await Promise.allSettled(FEEDS.map((f) => fetchFeed(f.url)));
  const sources = FEEDS.map((f, i) => ({
    name: f.name,
    events: settled[i].status === "fulfilled" ? settled[i].value : [],
  })).filter((s) => s.events.length > 0);
  // Only cache when at least one feed worked; failures retry next request
  // (fallback snapshot covers the gap meanwhile).
  if (sources.length > 0) memoryCache = { at: Date.now(), sources };
  return sources;
}

export async function getActiveFestival(
  now: Date = new Date(),
): Promise<{ active: ActiveFestival | null; sources: string[] }> {
  const sources = await getFestivalSources().catch(() => []);
  const dated = buildDatedFestivals(sources, now);
  return {
    active: activeFestivalFrom(dated, now),
    sources: sources.length ? sources.map((s) => s.name) : ["fallback-snapshot"],
  };
}
