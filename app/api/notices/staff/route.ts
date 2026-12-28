import { NextResponse } from "next/server";
import { notices as staticNotices } from "@/data/notices";
import { readNotices } from "@/lib/notices-store";
import { validateNotices } from "@/lib/notices-validate";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Staff-only read of the home notices list, including the website link and
// documents that the public GET /api/notices strips out.
// Auth: same signed session cookie as the other staff API routes
// (lib/resume-auth, set by /api/auth/login). Any logged-in staff role may
// read; no session = 401 and no notice data at all.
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
    const record = await readNotices();
    if (record?.notices?.length) {
      const validated = validateNotices({ notices: record.notices });
      if ("notices" in validated) {
        return NextResponse.json(
          { ok: true, notices: validated.notices, source: "auto", updated_at: record.updated_at },
          { headers },
        );
      }
    }
  } catch {
    // Table missing / Supabase unreachable: fall through to static list.
  }
  return NextResponse.json(
    { ok: true, notices: staticNotices, source: "fallback", updated_at: null },
    { headers },
  );
}
