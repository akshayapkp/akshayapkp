import { NextResponse } from "next/server";
import { readJobs } from "@/lib/jobs-store";
import { validateJobs } from "@/lib/jobs-core";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Staff-only read: full job list including source, category code and
// official link, shown in the /dashboard/notices job sections.
// Same signed session cookie as /api/notices/staff; no session = 401.
export async function GET() {
  let session = null;
  try {
    session = await getResumeSession();
  } catch {
    session = null;
  }
  if (!session) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const headers = { "Cache-Control": "private, no-store" };
  try {
    const record = await readJobs();
    if (record?.jobs?.length) {
      const validated = validateJobs({ jobs: record.jobs });
      if ("jobs" in validated) {
        return NextResponse.json(
          { ok: true, jobs: validated.jobs, source: "auto", updated_at: record.updated_at },
          { headers },
        );
      }
    }
  } catch {
    // Table missing / Supabase unreachable: empty list until setup + first update.
  }
  return NextResponse.json(
    { ok: true, jobs: [], source: "fallback", updated_at: null },
    { headers },
  );
}
