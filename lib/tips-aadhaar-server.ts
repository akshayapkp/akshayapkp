import "server-only";

/* Tips & Tricks + Aadhaar Desk — shared storage (2027-01-01).
 * One akshaya_shared_records row for staff tips + SOP entries +
 * watcher state (same pattern as status-links; no migration), plus
 * one row per login for the daily checklists. `previous` keeps a
 * one-step rollback of the desk payload. */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  deskDataFromPayload,
  newWatcherTitles,
  sanitizeChecklist,
  type ChecklistState,
  type TipsDeskData,
  type WatcherAlert,
} from "@/lib/tips-aadhaar-core";
import { getIstDayKey } from "@/lib/resume-auth";

export const TIPS_STORAGE_KEY = "tips-aadhaar-desk";
const DESK_RECORD_ID = "desk";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type TipsDb = SupabaseClient<any, any, any>;

export function tipsDb(): TipsDb | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function readDeskData(db: TipsDb): Promise<TipsDeskData> {
  const { data, error } = await db
    .from("akshaya_shared_records")
    .select("payload")
    .eq("storage_key", TIPS_STORAGE_KEY)
    .eq("record_id", DESK_RECORD_ID)
    .maybeSingle();
  if (error) throw error;
  return deskDataFromPayload(data?.payload ?? null);
}

export async function saveDeskData(
  db: TipsDb,
  username: string,
  previous: TipsDeskData,
  next: TipsDeskData,
): Promise<TipsDeskData> {
  const { error } = await db.from("akshaya_shared_records").upsert(
    {
      storage_key: TIPS_STORAGE_KEY,
      record_id: DESK_RECORD_ID,
      payload: { ...next, previous },
      updated_at: new Date().toISOString(),
      updated_by: username,
    },
    { onConflict: "storage_key,record_id" },
  );
  if (error) throw error;
  return next;
}

const checklistRecordId = (username: string) =>
  `checklist:${username.trim().toLowerCase().slice(0, 60)}`;

export async function readChecklist(db: TipsDb, username: string): Promise<ChecklistState> {
  const { data, error } = await db
    .from("akshaya_shared_records")
    .select("payload")
    .eq("storage_key", TIPS_STORAGE_KEY)
    .eq("record_id", checklistRecordId(username))
    .maybeSingle();
  if (error) throw error;
  return sanitizeChecklist(data?.payload ?? null, getIstDayKey());
}

export async function saveChecklist(
  db: TipsDb,
  username: string,
  state: ChecklistState,
): Promise<ChecklistState> {
  const clean = sanitizeChecklist(state, getIstDayKey());
  const { error } = await db.from("akshaya_shared_records").upsert(
    {
      storage_key: TIPS_STORAGE_KEY,
      record_id: checklistRecordId(username),
      payload: clean,
      updated_at: new Date().toISOString(),
      updated_by: username,
    },
    { onConflict: "storage_key,record_id" },
  );
  if (error) throw error;
  return clean;
}

/* ---- Daily UIDAI SOP watcher --------------------------------------
 * Fetches the official Circulars + Office Memorandums listing pages,
 * extracts circular titles, and records titles never seen before as
 * pending alerts in the Desk. Rules/entries NEVER change on their
 * own — admin confirms an alert in the tool (adds the SOP entry) or
 * dismisses it (Irfan's latest-SOP rule). The dashboard bell is the
 * homepage-notices feed, so alerts surface as a banner inside the
 * Aadhaar Desk instead of writing into that feed. */

const UIDAI_PAGES = [
  {
    page: "Circulars",
    url: "https://uidai.gov.in/en/about-uidai/legal-framework/circulars.html",
  },
  {
    page: "Office Memorandums",
    url: "https://uidai.gov.in/en/about-uidai/legal-framework/office-memorandums.html",
  },
];

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

/** Anchor texts that look like circular/SOP titles (long, dated or
 *  SOP/circular wording), with their href resolved. */
export function extractUidaiTitles(
  html: string,
  baseUrl: string,
): { title: string; link: string }[] {
  const out: { title: string; link: string }[] = [];
  const seen = new Set<string>();
  const anchorRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchorRe.exec(html)) !== null) {
    const title = decodeEntities(match[2].replace(/<[^>]+>/g, " "))
      .replace(/\s+/g, " ")
      .trim();
    if (title.length < 25 || title.length > 300) continue;
    if (!/(sop|circular|memorandum|corrigendum|aadhaar|enrol|update)/i.test(title)) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    let link = "";
    try {
      link = new URL(match[1], baseUrl).toString();
      if (!link.startsWith("https://")) link = "";
    } catch {
      link = "";
    }
    out.push({ title, link });
    if (out.length >= 120) break;
  }
  return out;
}

export interface WatcherRunResult {
  checkedAt: string;
  pagesOk: number;
  foundTitles: number;
  newAlerts: number;
  baseline: boolean;
}

export async function runUidaiWatcher(db: TipsDb, actor: string): Promise<WatcherRunResult> {
  const data = await readDeskData(db);
  const found: { title: string; link: string; page: string }[] = [];
  let pagesOk = 0;
  for (const { page, url } of UIDAI_PAGES) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "AKSHAYA-POOKIPARAMB SOP watcher" },
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) continue;
      const html = await res.text();
      pagesOk += 1;
      for (const item of extractUidaiTitles(html, url)) found.push({ ...item, page });
    } catch (error) {
      console.error("[tips-aadhaar] UIDAI watcher fetch failed", page, error);
    }
  }
  const checkedAt = new Date().toISOString();
  if (pagesOk === 0) {
    return { checkedAt, pagesOk, foundTitles: 0, newAlerts: 0, baseline: false };
  }
  const baseline = data.watcher.seenTitles.length === 0;
  const freshTitles = new Set(newWatcherTitles(data.watcher.seenTitles, found.map((f) => f.title)));
  const alerts: WatcherAlert[] = found
    .filter((f) => freshTitles.has(f.title))
    .map((f) => ({
      id: `alert-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      title: f.title,
      link: f.link,
      foundAt: checkedAt,
      page: f.page,
    }));
  const seenTitles = Array.from(
    new Set([...data.watcher.seenTitles, ...found.map((f) => f.title)]),
  ).slice(-400);
  const next: TipsDeskData = {
    ...data,
    watcher: {
      lastCheckedAt: checkedAt,
      seenTitles,
      pendingAlerts: [...alerts, ...data.watcher.pendingAlerts].slice(0, 30),
    },
  };
  await saveDeskData(db, actor, data, next);
  return {
    checkedAt,
    pagesOk,
    foundTitles: found.length,
    newAlerts: alerts.length,
    baseline,
  };
}
