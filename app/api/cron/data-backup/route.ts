import { NextResponse } from "next/server";
import { runBackup } from "@/lib/data-safety-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/* Weekly Vercel cron (see vercel.json): Sunday 20:30 IST.
 * Same CRON_SECRET bearer check as the other crons. Idempotent —
 * skips when a successful backup already exists this IST week. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || authorization !== "Bearer " + secret)
    return NextResponse.json({ success: false, message: "Unauthorized." }, { status: 401 });
  const result = await runBackup({ trigger: "cron", actor: "system (weekly cron)" });
  return NextResponse.json(
    {
      success: result.ok,
      skipped: result.skipped ?? false,
      filename: result.filename ?? null,
      sizeBytes: result.sizeBytes ?? null,
      rowCount: result.rowCount ?? null,
      message: result.messageMl,
    },
    { status: result.ok ? 200 : 500 },
  );
}
