import { createClient } from "@supabase/supabase-js";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Notice } from "@/data/notices";

// Storage for the auto-updated home notices list.
// Production: Supabase table home_notices (single row id=1, see
// supabase/migrations/202612280002_home_notices.sql), service-role only
// for writes; previous list kept in `previous` for rollback.
// Local demo (no Supabase env, or NOTICES_LOCAL_STORE=1): JSON file in
// the OS temp dir so dummy testing never touches production.

export interface NoticesRecord {
  notices: Notice[];
  previous: Notice[] | null;
  updated_at: string;
}

const useLocalStore = () =>
  process.env.NOTICES_LOCAL_STORE === "1" ||
  (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY);

function db() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const LOCAL_FILE = path.join(os.tmpdir(), "akshaya-home-notices-demo.json");

export async function readNotices(): Promise<NoticesRecord | null> {
  if (useLocalStore()) {
    try { return JSON.parse(await fs.readFile(LOCAL_FILE, "utf8")); }
    catch { return null; }
  }
  const { data, error } = await db()
    .from("home_notices").select("notices, previous, updated_at").eq("id", 1).maybeSingle();
  if (error) throw error;
  return data as NoticesRecord | null;
}

export async function writeNotices(notices: Notice[]): Promise<NoticesRecord> {
  const current = await readNotices().catch(() => null);
  const record: NoticesRecord = {
    notices,
    previous: current?.notices ?? null,
    updated_at: new Date().toISOString(),
  };
  if (useLocalStore()) {
    await fs.writeFile(LOCAL_FILE, JSON.stringify(record), "utf8");
    return record;
  }
  const { error } = await db().from("home_notices").upsert({ id: 1, ...record });
  if (error) throw error;
  return record;
}
