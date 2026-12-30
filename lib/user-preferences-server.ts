/**
 * Server storage for per-login preferences (Area 10, 2026-12-30).
 *
 * Rows in the existing akshaya_shared_records table — no migration:
 *   storage_key = "user-preferences"
 *   record_id   = normalized username   (that login's own panel)
 *   record_id   = "__common__"          (admin common defaults)
 *   payload     = { prefs: { <key>: <value>, ... } }
 *
 * Identity is supplied by the caller from the verified server session
 * only. This module never accepts a username from request data.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  COMMON_RECORD_ID,
  USER_PREFS_STORAGE_KEY,
  prefsFromPayload,
  recordIdForUsername,
  type PrefBag,
  type PrefKey,
  type PrefScope,
} from "./user-preferences";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PrefsDb = SupabaseClient<any, any, any>;

export function prefsDb(): PrefsDb | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function readRow(db: PrefsDb, recordId: string): Promise<PrefBag> {
  const { data, error } = await db
    .from("akshaya_shared_records")
    .select("payload")
    .eq("storage_key", USER_PREFS_STORAGE_KEY)
    .eq("record_id", recordId)
    .maybeSingle();
  if (error) throw error;
  return prefsFromPayload(data?.payload ?? null);
}

export async function readOwnAndCommon(
  db: PrefsDb,
  username: string
): Promise<{ own: PrefBag; common: PrefBag }> {
  const [own, common] = await Promise.all([
    readRow(db, recordIdForUsername(username)),
    readRow(db, COMMON_RECORD_ID),
  ]);
  return { own, common };
}

/**
 * Set (or clear, when value is null) one key in the own/common row.
 * Read-merge-write so other keys in the row are preserved; the
 * previous bag is kept in the payload for one-step rollback, same as
 * the status-links pattern.
 */
export async function writePreference(
  db: PrefsDb,
  username: string,
  scope: PrefScope,
  key: PrefKey,
  value: unknown
): Promise<PrefBag> {
  const recordId = scope === "common" ? COMMON_RECORD_ID : recordIdForUsername(username);
  const previous = await readRow(db, recordId);
  const next: PrefBag = { ...previous };
  if (value === null) delete next[key];
  else next[key] = value;
  const { error } = await db.from("akshaya_shared_records").upsert(
    {
      storage_key: USER_PREFS_STORAGE_KEY,
      record_id: recordId,
      payload: { prefs: next, previous },
      updated_at: new Date().toISOString(),
      updated_by: username,
    },
    { onConflict: "storage_key,record_id" }
  );
  if (error) throw error;
  return next;
}
