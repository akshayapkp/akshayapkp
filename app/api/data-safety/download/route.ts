import { NextResponse } from "next/server";
import { requireDataSafetyAccess, runBackup } from "@/lib/data-safety-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Fresh backup as a file download — admin/permission only.
 *  The file contains business data: keep it private. */
export async function GET() {
  const session = await requireDataSafetyAccess();
  if (!session)
    return NextResponse.json(
      { error: "ഈ file admin-ന് മാത്രമാണ്." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  const result = await runBackup({ trigger: "download", actor: session.username });
  if (!result.ok || !result.json)
    return NextResponse.json(
      { error: result.messageMl },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  return new NextResponse(result.json, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${result.filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
