import { NextResponse } from "next/server";
import { getResumeSession } from "@/lib/resume-auth";
import {
  TEMPLATE_FOLDER_NAME,
  fillDriveTemplate,
  listDriveTemplates,
} from "@/lib/resume-drive-templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Drive Templates for the Resume Builder (staff only).
 * GET  -> templates in the connected Drive "Resume Templates" folder.
 * POST -> { templateId, data } copy + fill placeholders + PDF export. */

const SETUP_MESSAGE =
  `Create a folder named "${TEMPLATE_FOLDER_NAME}" in the connected Google Drive ` +
  "and put Google Docs / Word (.docx) templates with {{name}}, {{phone}} style placeholders in it.";

export async function GET() {
  const session = await getResumeSession();
  if (!session) {
    return NextResponse.json(
      { success: false, message: "Please sign in to use Drive Templates." },
      { status: 401 },
    );
  }
  try {
    const { folder, templates } = await listDriveTemplates();
    return NextResponse.json({
      success: true,
      folder,
      templates,
      setupMessage: folder ? null : SETUP_MESSAGE,
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : "Could not read Google Drive templates.",
      },
      { status: 502 },
    );
  }
}

export async function POST(request: Request) {
  const session = await getResumeSession();
  if (!session) {
    return NextResponse.json(
      { success: false, message: "Please sign in to use Drive Templates." },
      { status: 401 },
    );
  }
  try {
    const body = await request.json().catch(() => ({}));
    const templateId = typeof body?.templateId === "string" ? body.templateId : "";
    if (!templateId) {
      return NextResponse.json(
        { success: false, message: "Choose a template first." },
        { status: 400 },
      );
    }
    const data =
      body?.data && typeof body.data === "object" ? body.data : {};
    const filled = await fillDriveTemplate({ templateId, data });
    return NextResponse.json({ success: true, ...filled });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error ? error.message : "Could not fill that template.",
      },
      { status: 502 },
    );
  }
}
