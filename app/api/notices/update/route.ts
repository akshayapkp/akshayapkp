import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createHash, timingSafeEqual } from "node:crypto";
import { validateNotices } from "@/lib/notices-validate";
import { writeNotices } from "@/lib/notices-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Notices-only update endpoint for Instinct.
// Bearer token = env NOTICES_UPDATE_TOKEN (server-only). This token can
// ONLY replace the home notices list — it cannot touch code, GitHub,
// staff or customer data. If the env var is unset the endpoint is off.
// Revoke/rotate by changing the env var in Vercel and redeploying.

let lastWriteAt = 0; // basic in-memory rate limit (per server instance)

const NO_STORE = { "Cache-Control": "no-store" };

function tokenOk(request: Request): boolean {
  const expected = process.env.NOTICES_UPDATE_TOKEN || "";
  const header = request.headers.get("authorization") || "";
  const provided = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!provided) return false;
  // Hash both sides so the comparison is constant-time regardless of length.
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!process.env.NOTICES_UPDATE_TOKEN || process.env.NOTICES_UPDATE_TOKEN.length < 16) {
    return NextResponse.json(
      { ok: false, error: "Notices update is not enabled (NOTICES_UPDATE_TOKEN not set or too short, min 16 chars)" },
      { status: 503, headers: NO_STORE },
    );
  }
  const reqUrl = new URL(request.url);
  const isLocal = reqUrl.hostname === "localhost" || reqUrl.hostname === "127.0.0.1";
  if (process.env.NODE_ENV === "production" && !isLocal && reqUrl.protocol !== "https:") {
    return NextResponse.json({ ok: false, error: "HTTPS is required" }, { status: 400, headers: NO_STORE });
  }
  if (!tokenOk(request)) {
    return NextResponse.json({ ok: false, error: "Invalid or missing token" }, { status: 401, headers: NO_STORE });
  }
  const now = Date.now();
  if (now - lastWriteAt < 30_000) {
    return NextResponse.json(
      { ok: false, error: "Too frequent: wait 30 seconds between updates" },
      { status: 429, headers: NO_STORE },
    );
  }
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body must be valid JSON" }, { status: 400, headers: NO_STORE });
  }
  const validated = validateNotices(payload);
  if ("error" in validated) {
    return NextResponse.json({ ok: false, error: validated.error }, { status: 400, headers: NO_STORE });
  }
  try {
    const record = await writeNotices(validated.notices);
    lastWriteAt = now;
    try { revalidatePath("/"); revalidatePath("/dashboard/notices"); } catch { /* never fail the update */ }
    return NextResponse.json({
      ok: true,
      count: record.notices.length,
      updated_at: record.updated_at,
      note: "Previous list kept for rollback. Links stored for staff/reference only, not shown publicly.",
    }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Storage unavailable (has the home_notices migration been run?)" },
      { status: 503, headers: NO_STORE },
    );
  }
}
