import { NextResponse } from "next/server";
import { readJobs } from "@/lib/jobs-store";
import { activeJobs, toPublicJob, validateJobs } from "@/lib/jobs-core";
import { todayInKerala } from "@/lib/jobs-display";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public read for ജോബ് തിരയാം. Source, staff title, category code and
// official link are stripped SERVER-side (never sent to customers), and
// expired jobs are removed here too. Before the migration / first Instinct
// update this returns an empty list — never sample/demo jobs.
export async function GET() {
  try {
    const record = await readJobs();
    if (record?.jobs?.length) {
      const validated = validateJobs({ jobs: record.jobs });
      if ("jobs" in validated) {
        const jobs = activeJobs(validated.jobs, todayInKerala()).map(toPublicJob);
        return NextResponse.json(
          { ok: true, jobs, source: "auto", updated_at: record.updated_at },
          { headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } },
        );
      }
    }
  } catch {
    // Table missing / Supabase unreachable: empty list, page shows empty state.
  }
  return NextResponse.json(
    { ok: true, jobs: [], source: "fallback" },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } },
  );
}
