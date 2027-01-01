import { NextResponse } from "next/server";
import { runUidaiWatcher, tipsDb } from "@/lib/tips-aadhaar-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* Daily UIDAI SOP watcher (2027-01-01, Irfan's latest-SOP rule).
 * Same CRON_SECRET bearer pattern as tv-expiry / print-drive-cleanup.
 * New circular titles become pending alerts in the Aadhaar Desk;
 * nothing changes until admin confirms there. */

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || authorization !== "Bearer " + secret) {
    return NextResponse.json({ success: false, message: "Unauthorized." }, { status: 401 });
  }
  const db = tipsDb();
  if (!db) {
    return NextResponse.json(
      { success: false, message: "Database is not configured." },
      { status: 503 },
    );
  }
  try {
    const run = await runUidaiWatcher(db, "cron:uidai-sop-watcher");
    return NextResponse.json({ success: true, run });
  } catch (error) {
    console.error("UIDAI SOP watcher:", error);
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Watcher failed." },
      { status: 500 },
    );
  }
}
