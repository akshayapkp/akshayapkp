import { NextResponse } from "next/server";
import { readNotices } from "@/lib/notices-store";
import { validateNotices } from "@/lib/notices-validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public read of the auto-updated home notices list.
// Returns { ok: true, notices: [], source: "fallback" } when nothing is stored yet
// (table/migration not set up) so the homepage uses its static list.
export async function GET() {
  try {
    const record = await readNotices();
    if (record?.notices?.length) {
      const validated = validateNotices({ notices: record.notices });
      if ("notices" in validated) {
        // Links are staff/reference only — never send them publicly.
        const publicNotices = validated.notices.map(({ link: _link, ...rest }) => rest);
        return NextResponse.json(
          { ok: true, notices: publicNotices, source: "auto", updated_at: record.updated_at },
          { headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } },
        );
      }
    }
  } catch {
    // Table missing / Supabase unreachable: fall through to static list.
  }
  return NextResponse.json(
    { ok: true, notices: [], source: "fallback" },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } },
  );
}
