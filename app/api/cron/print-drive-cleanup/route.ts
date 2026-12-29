import { NextResponse } from "next/server";
import { runPrintDriveCleanup } from "@/lib/print-station-drive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Daily Vercel cron (see vercel.json): trash Print Station date
   folders older than the admin's keep-days setting. Same CRON_SECRET
   bearer pattern as /api/cron/tv-expiry; respects the ON/OFF setting
   and runs at most once per IST day. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || authorization !== "Bearer " + secret)
    return NextResponse.json({ success: false, message: "Unauthorized." }, { status: 401 });
  try {
    const result = await runPrintDriveCleanup({
      dryRun: false,
      trigger: "cron",
      actor: "system (daily cron)",
    });
    return NextResponse.json({ success: true, ...result });
  } catch (e) {
    console.error("Print Drive cleanup cron:", e);
    return NextResponse.json(
      { success: false, message: e instanceof Error ? e.message : "Cleanup failed." },
      { status: 500 },
    );
  }
}
