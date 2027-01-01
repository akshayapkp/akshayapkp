import { createClient } from "@supabase/supabase-js";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { NewsItem } from "@/lib/news-core";
import { fetchRssNews, type FeedStatus } from "@/lib/news-rss";

// Storage for ഇന്നത്തെ വാർത്തകൾ. Mirrors lib/jobs-store.ts: Supabase table
// home_news (single row id=1, supabase/migrations/20270101_home_news.sql),
// service-role only. Local dummy testing: NEWS_LOCAL_STORE=1 / no Supabase
// env -> JSON file in the OS temp dir.

export interface RssCache {
  items: NewsItem[];
  fetched_at: string;
  feeds: FeedStatus[];
}

export interface NewsRecord {
  items: NewsItem[];
  previous: NewsItem[] | null;
  hidden_ids: string[];
  rss_cache: RssCache | null;
  updated_at: string | null;
}

const EMPTY: NewsRecord = { items: [], previous: null, hidden_ids: [], rss_cache: null, updated_at: null };

const useLocalStore = () =>
  process.env.NEWS_LOCAL_STORE === "1" ||
  process.env.NOTICES_LOCAL_STORE === "1" ||
  (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY);

function db() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const LOCAL_FILE = path.join(os.tmpdir(), "akshaya-home-news-demo.json");

export async function readNewsRecord(): Promise<NewsRecord> {
  if (useLocalStore()) {
    try { return { ...EMPTY, ...JSON.parse(await fs.readFile(LOCAL_FILE, "utf8")) }; }
    catch { return { ...EMPTY }; }
  }
  const { data, error } = await db()
    .from("home_news")
    .select("items, previous, hidden_ids, rss_cache, updated_at")
    .eq("id", 1).maybeSingle();
  if (error) throw error;
  return data ? { ...EMPTY, ...(data as NewsRecord) } : { ...EMPTY };
}

async function writeRecord(record: NewsRecord): Promise<NewsRecord> {
  if (useLocalStore()) {
    await fs.writeFile(LOCAL_FILE, JSON.stringify(record), "utf8");
    return record;
  }
  const { error } = await db().from("home_news").upsert({ id: 1, ...record });
  if (error) throw error;
  return record;
}

/** Instinct full-list replace; hidden ids + RSS cache are preserved. */
export async function writeInstinctNews(items: NewsItem[]): Promise<NewsRecord> {
  const current = await readNewsRecord().catch(() => ({ ...EMPTY }));
  return writeRecord({
    ...current,
    items,
    previous: current.items.length ? current.items : null,
    updated_at: new Date().toISOString(),
  });
}

export async function setNewsHidden(id: string, hidden: boolean): Promise<NewsRecord> {
  const current = await readNewsRecord();
  const set = new Set(current.hidden_ids);
  if (hidden) set.add(id); else set.delete(id);
  return writeRecord({ ...current, hidden_ids: [...set].slice(-200) });
}

export const RSS_CACHE_MS = 30 * 60 * 1000;

/** RSS items from cache; refetch when older than 30 min (or forced).
 *  Fetch/write failures fall back to whatever cache exists. */
export async function getRssItems(
  record: NewsRecord,
  opts: { force?: boolean } = {},
): Promise<{ items: NewsItem[]; cache: RssCache | null; refreshed: boolean }> {
  const cache = record.rss_cache;
  const fresh = cache && Date.now() - new Date(cache.fetched_at).getTime() < RSS_CACHE_MS;
  if (fresh && !opts.force) return { items: cache.items, cache, refreshed: false };
  try {
    const { items, feeds } = await fetchRssNews();
    const next: RssCache = { items, fetched_at: new Date().toISOString(), feeds };
    await writeRecord({ ...record, rss_cache: next }).catch(() => null);
    return { items, cache: next, refreshed: true };
  } catch {
    return { items: cache?.items ?? [], cache, refreshed: false };
  }
}
