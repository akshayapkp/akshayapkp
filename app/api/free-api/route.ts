import { NextResponse } from "next/server";
import { getResumeSession } from "@/lib/resume-auth";
import { sanitizeEntries, sanitizeFreeApiSettings } from "@/lib/free-api-core";
import { getFreeApiPublic, readFreeApiStored, writeFreeApiStored } from "@/lib/free-api-server";

/* Free-API features (2027-01-01). GET public: toggles + fresh public
 * data only (no personal data; PNRs are never sent here or stored).
 * PUT admin-only: toggles + admin-managed entries (deadlines, fuel,
 * lottery result, UIDAI alerts). ?admin=1 (admin session) also
 * returns the raw entries for the settings editor. */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const data = await getFreeApiPublic();
  const wantsAdmin = new URL(request.url).searchParams.get("admin") === "1";
  if (wantsAdmin) {
    const session = await getResumeSession().catch(() => null);
    if (session && String(session.role).toLowerCase() === "admin") {
      const stored = await readFreeApiStored();
      return NextResponse.json({ ...data, entries: stored.entries },
        { headers: { "Cache-Control": "no-store" } });
    }
  }
  return NextResponse.json(data, { headers: { "Cache-Control": "public, max-age=300" } });
}

export async function PUT(request: Request) {
  const session = await getResumeSession().catch(() => null);
  if (!session) return NextResponse.json({ error: "വീണ്ടും login ചെയ്യൂ." }, { status: 401 });
  if (String(session.role).toLowerCase() !== "admin") {
    return NextResponse.json({ error: "Admin-ന് മാത്രമേ ഈ settings മാറ്റാൻ കഴിയൂ." }, { status: 403 });
  }
  try {
    const body = await request.json();
    const value = {
      settings: sanitizeFreeApiSettings(body?.settings),
      entries: sanitizeEntries(body?.entries),
    };
    if (!(await writeFreeApiStored(value))) {
      return NextResponse.json({ error: "Settings database configured അല്ല. പിന്നീട് ശ്രമിക്കൂ." }, { status: 503 });
    }
    return NextResponse.json({ success: true, ...value }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[free-api] PUT failed:", e);
    return NextResponse.json({ error: "Save ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കൂ." }, { status: 500 });
  }
}
