import { NextResponse } from "next/server";
import { removeDriveConnection, requirePrintStationAdmin } from "@/lib/print-station-drive";
export const runtime = "nodejs";
export async function POST() {
  if (!await requirePrintStationAdmin()) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  try { await removeDriveConnection(); return NextResponse.json({ success: true }); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not disconnect Drive." }, { status: 500 }); }
}
