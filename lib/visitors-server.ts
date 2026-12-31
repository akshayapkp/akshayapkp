import { createHash, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_VISITORS_SETTINGS,
  PAGE_GROUP_LABELS,
  aggregateStats,
  istDateKey,
  sanitizeVisitorsSettings,
  type PageGroup,
  type VisitorsSettings,
  type VisitorsStats,
} from "./visitors-core";

/* Server side of Visitors Count. Settings live in the existing
 * akshaya_shared_records (storage_key "visitors-count", mascot /
 * homepage-rates pattern — no SQL needed for settings). Visitor rows
 * live in public.site_visitors (migration 202612310001); until that
 * migration is run every call here fails soft and the homepage
 * simply shows no counter. */

const STORAGE_KEY = "visitors-count";
const RECORD_ID = "settings";
export const VISITOR_COOKIE = "akshaya_visitor";

export function visitorsDb(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function readVisitorsSettings(): Promise<VisitorsSettings> {
  const db = visitorsDb();
  if (!db) return DEFAULT_VISITORS_SETTINGS;
  try {
    const { data, error } = await db
      .from("akshaya_shared_records")
      .select("payload")
      .eq("storage_key", STORAGE_KEY)
      .eq("record_id", RECORD_ID)
      .maybeSingle();
    if (error) throw error;
    return sanitizeVisitorsSettings(data?.payload ?? DEFAULT_VISITORS_SETTINGS);
  } catch (error) {
    console.error("[visitors] settings read failed:", error);
    return DEFAULT_VISITORS_SETTINGS;
  }
}

export async function saveVisitorsSettings(
  settings: VisitorsSettings,
  username: string
): Promise<void> {
  const db = visitorsDb();
  if (!db) throw new Error("Settings database is not configured.");
  const { error } = await db.from("akshaya_shared_records").upsert(
    {
      storage_key: STORAGE_KEY,
      record_id: RECORD_ID,
      payload: settings,
      updated_at: new Date().toISOString(),
      updated_by: username,
    },
    { onConflict: "storage_key,record_id" }
  );
  if (error) throw error;
}

/** Irreversible daily-rotating hash of the random visitor cookie id.
 *  The cookie id itself is never stored; the hash changes every IST
 *  day, so rows cannot be linked across days. */
export function visitorHash(cookieId: string, dateKey: string): string {
  const secret =
    process.env.VISITOR_HASH_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "akshaya-visitors";
  return createHash("sha256")
    .update(`${secret}|${dateKey}|${cookieId}`)
    .digest("hex");
}

export function newVisitorCookieId(): string {
  return randomUUID();
}

export async function recordVisit(
  hash: string,
  dateKey: string,
  pageGroup: PageGroup,
  device: "mobile" | "desktop"
): Promise<void> {
  const db = visitorsDb();
  if (!db) return;
  const now = new Date().toISOString();
  // Insert-or-touch: first visit today creates the row, later visits
  // / heartbeats only move last_seen_at (once-per-day counting).
  const { error } = await db.from("site_visitors").upsert(
    {
      visitor_hash: hash,
      visit_date: dateKey,
      page_group: pageGroup,
      device,
      last_seen_at: now,
    },
    { onConflict: "visitor_hash,visit_date,page_group" }
  );
  if (error) throw error;
}

const EMPTY_STATS: VisitorsStats = {
  today: 0, week: 0, month: 0, total: 0, online: 0, mobilePercent: 0,
  pages: (Object.keys(PAGE_GROUP_LABELS) as PageGroup[]).map((group) => ({
    group, label: PAGE_GROUP_LABELS[group], count: 0,
  })),
};

export async function getVisitorsStats(): Promise<VisitorsStats> {
  const db = visitorsDb();
  if (!db) return EMPTY_STATS;
  const todayKey = istDateKey();
  const onlineSince = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  try {
    const { data, error } = await db.rpc("site_visitors_stats", {
      p_today: todayKey,
      p_online_since: onlineSince,
    });
    if (error) throw error;
    const raw = (data ?? {}) as Record<string, unknown>;
    const pageCounts = new Map<string, number>(
      (Array.isArray(raw.pages) ? raw.pages : []).map((p) => {
        const row = p as { group?: string; count?: number };
        return [String(row.group), Number(row.count) || 0];
      })
    );
    return {
      today: Number(raw.today) || 0,
      week: Number(raw.week) || 0,
      month: Number(raw.month) || 0,
      total: Number(raw.total) || 0,
      online: Number(raw.online) || 0,
      mobilePercent: Number(raw.mobilePercent) || 0,
      pages: (Object.keys(PAGE_GROUP_LABELS) as PageGroup[])
        .map((group) => ({
          group,
          label: PAGE_GROUP_LABELS[group],
          count: pageCounts.get(group) ?? 0,
        }))
        .sort((a, b) => b.count - a.count),
    };
  } catch (error) {
    // Migration not run yet / DB hiccup: counter hides, site works.
    console.error("[visitors] stats failed:", error);
    return EMPTY_STATS;
  }
}

/** Fallback aggregation kept for tests parity with the SQL function. */
export { aggregateStats };
