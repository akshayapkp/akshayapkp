import { NextResponse } from "next/server";
import { getResumeSession } from "@/lib/resume-auth";
import {
  recordAnalyzerError,
  recordToolUse,
} from "@/lib/website-analyzer-server";

/* Analyzer beacon: staff tool opens + client errors.
 * Signed-in staff only (public/customer pages are never tracked
 * here — Visitors Count covers those). Always 200: tracking must
 * never break or slow a staff page, and stays inert until the
 * analyzer migration runs. */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getResumeSession().catch(() => null);
    if (!session) return NextResponse.json({ ok: false }, { status: 200 });
    const body = await request.json().catch(() => ({}));
    const path = String(body?.path || "").split(/[?#]/)[0].slice(0, 200);
    if (!path.startsWith("/")) return NextResponse.json({ ok: false });
    if (body?.type === "error") {
      const result = await recordAnalyzerError(path, body?.message);
      return NextResponse.json({ ok: result.recorded, isNew: result.isNew });
    }
    const result = await recordToolUse(path, session.username, session.role);
    return NextResponse.json({ ok: true, counted: result.counted });
  } catch {
    return NextResponse.json({ ok: false });
  }
}
