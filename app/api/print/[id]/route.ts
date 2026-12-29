import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/app/lib/status-center-server";
import { DRIVE_FORMS_SETUP_MESSAGE, driveFormsApiKey } from "@/lib/drive-forms-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Fetch a form PDF from Drive for the in-page viewer.
 * Staff-only; the Drive API key comes from server env
 * (DRIVE_FORMS_API_KEY) — it was previously hard-coded in client
 * code and browser-visible (fixed 2026-12-30). */

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await requireStaff();
  if (denied) return denied;

  const { id } = await params;
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
    return new NextResponse("Invalid file ID", { status: 400 });
  }

  const apiKey = driveFormsApiKey(process.env);
  if (!apiKey) {
    return new NextResponse(DRIVE_FORMS_SETUP_MESSAGE, { status: 503 });
  }

  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&key=${encodeURIComponent(apiKey)}`;

  let response: Response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return new NextResponse("Unable to fetch PDF", { status: 502 });
  }

  if (!response.ok) {
    return new NextResponse("Unable to fetch PDF", {
      status: response.status === 404 ? 404 : 502,
    });
  }

  const pdf = await response.arrayBuffer();

  return new NextResponse(pdf, {
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
