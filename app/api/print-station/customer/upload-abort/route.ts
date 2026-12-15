import { NextResponse } from "next/server";
import { getDriveAccessToken } from "@/lib/print-station-drive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const orderId = String(body.orderId || "");
    const ids = Array.isArray(body.ids) ? body.ids.map(String).filter(Boolean).slice(0, 30) : [];
    if (!/^[0-9a-f-]{36}$/i.test(orderId) || !ids.length) {
      return NextResponse.json({ success: true, deleted: 0 });
    }
    const { accessToken, connection } = await getDriveAccessToken();
    let deleted = 0;
    for (const id of ids) {
      const response = await fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(id) + "?fields=id,parents,description", {
        headers: { Authorization: "Bearer " + accessToken }, cache: "no-store",
      });
      if (!response.ok) continue;
      const file = await response.json();
      if (file.id !== id || !Array.isArray(file.parents) || !file.parents.includes(connection.drive_folder_id) || !String(file.description || "").includes("Akshaya PKP Print Station order " + orderId)) continue;
      const result = await fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(id), {
        method: "DELETE", headers: { Authorization: "Bearer " + accessToken }, cache: "no-store",
      });
      if (result.ok || result.status === 404) deleted++;
    }
    return NextResponse.json({ success: true, deleted });
  } catch (error) {
    console.error("Print Station upload abort:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not clean up the incomplete upload." }, { status: 500 });
  }
}
