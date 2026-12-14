import { NextResponse } from "next/server";
import { getDriveConnection, requirePrintStationAdmin } from "@/lib/print-station-drive";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  if (!await requirePrintStationAdmin()) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  try {
    const connection = await getDriveConnection();
    return NextResponse.json({ connected: !!connection, account: connection ? {
      email: connection.google_email, folderName: connection.drive_folder_name,
      folderId: connection.drive_folder_id, connectedAt: connection.connected_at,
    } : null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load Drive status." }, { status: 500 });
  }
}
