import { NextResponse } from "next/server";
import { getDriveAccessToken } from "@/lib/print-station-drive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const allowedTypes = new Set([
  "application/pdf", "image/jpeg", "image/png", "image/webp",
  "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export async function POST(req: Request) {
  try {
    const input = await req.json();
    const fileName = String(input.fileName || "").trim().slice(0, 180);
    const mimeType = String(input.mimeType || "application/octet-stream");
    const size = Number(input.size);
    const orderId = String(input.orderId || "");
    if (!fileName || !allowedTypes.has(mimeType)) {
      return NextResponse.json({ error: "Choose a supported PDF, image or Word file." }, { status: 400 });
    }
    if (!Number.isFinite(size) || size <= 0 || size > 50 * 1024 * 1024) {
      return NextResponse.json({ error: "Each file must be between 1 byte and 50 MB." }, { status: 413 });
    }
    if (!/^[0-9a-f-]{36}$/i.test(orderId)) {
      return NextResponse.json({ error: "Invalid order session. Please restart the order." }, { status: 400 });
    }

    const { accessToken, connection } = await getDriveAccessToken();
    if (!connection.drive_folder_id) throw new Error("The connected Google Drive folder is missing.");
    const metadata = {
      name: fileName,
      parents: [connection.drive_folder_id],
      description: "Akshaya PKP Print Station order " + orderId,
    };
    const response = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + accessToken,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": mimeType,
        "X-Upload-Content-Length": String(size),
      },
      body: JSON.stringify(metadata),
      cache: "no-store",
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error?.error?.message || "Could not prepare Google Drive upload.");
    }
    const uploadUrl = response.headers.get("Location");
    if (!uploadUrl) throw new Error("Google Drive did not return an upload session.");
    return NextResponse.json({ success: true, uploadUrl });
  } catch (error) {
    console.error("Print Station upload session:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not start file upload." }, { status: 500 });
  }
}
