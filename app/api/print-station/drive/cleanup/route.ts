import { NextResponse } from "next/server";
import {
  getDriveCleanupState,
  requirePrintStationAdmin,
  runPrintDriveCleanup,
} from "@/lib/print-station-drive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Admin-only: cleanup state (setting + audit log), preview (dry-run,
   deletes nothing), manual Clean now, and the once-a-day opportunistic
   auto run fired when an admin opens Print Station / its Settings. */
export async function GET() {
  if (!(await requirePrintStationAdmin()))
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  try {
    return NextResponse.json(await getDriveCleanupState());
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Cleanup state failed." },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  const admin = await requirePrintStationAdmin();
  if (!admin)
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  try {
    const action = String((await req.json().catch(() => ({})))?.action || "");
    if (action === "preview")
      return NextResponse.json(
        await runPrintDriveCleanup({ dryRun: true, trigger: "preview", actor: admin.username }),
      );
    if (action === "clean")
      return NextResponse.json(
        await runPrintDriveCleanup({ dryRun: false, trigger: "manual", actor: admin.username }),
      );
    if (action === "auto")
      return NextResponse.json(
        await runPrintDriveCleanup({ dryRun: false, trigger: "auto", actor: "system (admin open)" }),
      );
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Cleanup failed." },
      { status: 500 },
    );
  }
}
