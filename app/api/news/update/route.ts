import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createHash, timingSafeEqual } from "node:crypto";
import { validateNews } from "@/lib/news-core";
import { writeInstinctNews } from "@/lib/news-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// News-list update endpoint for Instinct, mirroring /api/notices/update and
// /api/jobs/update. Same notices-only bearer token (NOTICES_UPDATE_TOKEN):
// it can ONLY replace the notices, jobs and news lists — never code,
// GitHub, staff or customer data. Full-list replace, max 40 items.

let lastWriteAt = 0;
const NO_STORE = { "Cache-Control": "no-store" };

function tokenOk(request: Request): boolean {
  const expected = process.env.NOTICES_UPDATE_TOKEN || "";
  const header = request.headers.get("authorization") || "";
  const provided = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!provided) return false;
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!process.env.NOTICES_UPDATE_TOKEN || process.env.NOTICES_UPDATE_TOKEN.length < 16) {
    return NextResponse.json(
      { ok: false, error: "News update is not enabled (NOTICES_UPDATE_TOKEN not set or too short, min 16 chars)" },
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
  const validated = validateNews(payload);
  if ("error" in validated) {
    return NextResponse.json({ ok: false, error: validated.error }, { status: 400, headers: NO_STORE });
  }
  try {
    const record = await writeInstinctNews(validated.items);
    lastWriteAt = now;
    try { revalidatePath("/"); revalidatePath("/news"); revalidatePath("/dashboard/notices"); } catch { /* never fail the update */ }
    return NextResponse.json({
      ok: true,
      count: record.items.length,
      updated_at: record.updated_at,
      note: "Previous list kept for rollback. Staff-hidden items stay hidden.",
    }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Storage unavailable (has the home_news migration been run?)" },
      { status: 503, headers: NO_STORE },
    );
  }
}
