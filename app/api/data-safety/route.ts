import { NextResponse } from "next/server";
import {
  dataSafetyDb,
  getDataSafetyStatus,
  requireDataSafetyAccess,
  runBackup,
  saveChecklist,
} from "@/lib/data-safety-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const DENIED = {
  error: "ഈ page admin-ന് മാത്രമാണ്. Admin login ഉപയോഗിക്കൂ.",
};

export async function GET() {
  const session = await requireDataSafetyAccess();
  if (!session) return NextResponse.json(DENIED, { status: 403, headers: NO_STORE });
  const status = await getDataSafetyStatus();
  return NextResponse.json({ success: true, ...status }, { headers: NO_STORE });
}

/** POST { action: "backup" } — manual backup to Drive (admin,
 *  rate-limited server-side). No restore action exists. */
export async function POST(request: Request) {
  const session = await requireDataSafetyAccess();
  if (!session) return NextResponse.json(DENIED, { status: 403, headers: NO_STORE });
  const body = await request.json().catch(() => ({}));
  if (body?.action !== "backup")
    return NextResponse.json(
      { success: false, error: "അറിയാത്ത action ആണ്." },
      { status: 400, headers: NO_STORE },
    );
  const result = await runBackup({ trigger: "manual", actor: session.username });
  return NextResponse.json(
    { success: result.ok, ...result, json: undefined },
    { status: result.ok ? 200 : 502, headers: NO_STORE },
  );
}

/** PUT { checklist } — account-safety checklist ticks. */
export async function PUT(request: Request) {
  const session = await requireDataSafetyAccess();
  if (!session) return NextResponse.json(DENIED, { status: 403, headers: NO_STORE });
  const db = dataSafetyDb();
  if (!db)
    return NextResponse.json(
      { success: false, error: "Database setup ആയിട്ടില്ല." },
      { status: 503, headers: NO_STORE },
    );
  const body = await request.json().catch(() => ({}));
  try {
    const checklist = await saveChecklist(db, body?.checklist, session.username);
    return NextResponse.json({ success: true, checklist }, { headers: NO_STORE });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "Save നടന്നില്ല." },
      { status: 500, headers: NO_STORE },
    );
  }
}
