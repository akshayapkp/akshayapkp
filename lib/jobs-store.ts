import { createClient } from "@supabase/supabase-js";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { JobNotice } from "@/lib/jobs-core";

// Storage for the auto-updated job notifications list (ജോബ് തിരയാം).
// Mirrors lib/notices-store.ts: Supabase table home_jobs (single row id=1,
// supabase/migrations/20270101_home_jobs.sql), service-role only because the
// row contains staff-only source/category-code/link inside the jsonb.
// Local dummy testing (no Supabase env, or JOBS_LOCAL_STORE=1 /
// NOTICES_LOCAL_STORE=1): JSON file in the OS temp dir.

export interface JobsRecord {
  jobs: JobNotice[];
  previous: JobNotice[] | null;
  updated_at: string;
}

const useLocalStore = () =>
  process.env.JOBS_LOCAL_STORE === "1" ||
  process.env.NOTICES_LOCAL_STORE === "1" ||
  (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY);

function db() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const LOCAL_FILE = path.join(os.tmpdir(), "akshaya-home-jobs-demo.json");

export async function readJobs(): Promise<JobsRecord | null> {
  if (useLocalStore()) {
    try { return JSON.parse(await fs.readFile(LOCAL_FILE, "utf8")); }
    catch { return null; }
  }
  const { data, error } = await db()
    .from("home_jobs").select("jobs, previous, updated_at").eq("id", 1).maybeSingle();
  if (error) throw error;
  return data as JobsRecord | null;
}

export async function writeJobs(jobs: JobNotice[]): Promise<JobsRecord> {
  const current = await readJobs().catch(() => null);
  const record: JobsRecord = {
    jobs,
    previous: current?.jobs ?? null,
    updated_at: new Date().toISOString(),
  };
  if (useLocalStore()) {
    await fs.writeFile(LOCAL_FILE, JSON.stringify(record), "utf8");
    return record;
  }
  const { error } = await db().from("home_jobs").upsert({ id: 1, ...record });
  if (error) throw error;
  return record;
}
