import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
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

function tokenOk(request: Request): boolean {
  const expected = process.env.NOTICES_UPDATE_TOKEN || "";
  const header = request.headers.get("authorization") || "";
  const provided = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!process.env.NOTICES_UPDATE_TOKEN) {
    return NextResponse.json(
      { error: "Notices update is not enabled (NOTICES_UPDATE_TOKEN not set)" },
      { status: 503 },
    );
  }
  if (!tokenOk(request)) {
    return NextResponse.json({ error: "Invalid or missing token" }, { status: 401 });
  }
  const now = Date.now();
  if (now - lastWriteAt < 30_000) {
    return NextResponse.json(
      { error: "Too frequent: wait 30 seconds between updates" },
      { status: 429 },
    );
  }
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Body must be valid JSON" }, { status: 400 });
  }
  const validated = validateNotices(payload);
  if ("error" in validated) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }
  try {
    const record = await writeNotices(validated.notices);
    lastWriteAt = now;
    return NextResponse.json({
      ok: true,
      count: record.notices.length,
      updated_at: record.updated_at,
      note: "Previous list kept for rollback. Links stored for staff/reference only, not shown publicly.",
    });
  } catch {
    return NextResponse.json(
      { error: "Storage unavailable (has the home_notices migration been run?)" },
      { status: 503 },
    );
  }
}
