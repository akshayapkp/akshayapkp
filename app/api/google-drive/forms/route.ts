import { NextResponse } from "next/server";
import { requireStaff } from "@/app/lib/status-center-server";
import {
  DRIVE_FORMS_SETUP_MESSAGE,
  buildDriveFormsListUrl,
  driveFormsConfig,
  sanitizeDriveFiles,
} from "@/lib/drive-forms-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Application Forms Library listing — server-side only.
 * The Drive API key lives in server env (DRIVE_FORMS_API_KEY) and is
 * never sent to the browser; staff get file metadata only. This
 * replaces the old client-side fetch that exposed the key in the
 * browser bundle (2026-12-30). */

const noStore = { headers: { "Cache-Control": "no-store, max-age=0" } };

export async function GET() {
  const denied = await requireStaff();
  if (denied) return denied;

  const config = driveFormsConfig(process.env);
  if (!config) {
    return NextResponse.json(
      { setupNeeded: true, error: DRIVE_FORMS_SETUP_MESSAGE, files: [] },
      { status: 503, ...noStore }
    );
  }

  try {
    const response = await fetch(buildDriveFormsListUrl(config), {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      return NextResponse.json(
        { error: "Google Drive request failed. Please try Refresh again.", files: [] },
        { status: 502, ...noStore }
      );
    }
    const data = await response.json();
    return NextResponse.json({ files: sanitizeDriveFiles(data) }, noStore);
  } catch {
    return NextResponse.json(
      { error: "Google Drive request failed. Please try Refresh again.", files: [] },
      { status: 502, ...noStore }
    );
  }
}
