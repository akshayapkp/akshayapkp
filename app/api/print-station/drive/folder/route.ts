import { NextResponse } from "next/server";
import { getDriveAccessToken, requirePrintStationAdmin } from "@/lib/print-station-drive";
export const runtime = "nodejs";
export async function GET() {
  if (!await requirePrintStationAdmin()) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  try {
    const { accessToken, connection } = await getDriveAccessToken();
    const response = await fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(connection.drive_folder_id) + "?fields=id,name,webViewLink", { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" });
    const folder = await response.json();
    if (!response.ok) return NextResponse.json({ error: folder?.error?.message || "Folder unavailable." }, { status: 502 });
    return NextResponse.json({ folder });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not verify Drive folder." }, { status: 502 }); }
}
