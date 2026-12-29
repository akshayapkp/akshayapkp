import { NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { getResumeSession } from "@/lib/resume-auth";
import { attendanceDb } from "@/lib/attendance-server";

export const runtime = "nodejs";

/* Admin only. Returns the current permanent office QR token, creating it on
   first use. With { rotate: true } a brand-new token replaces it: the old
   printed QR (and any photo of it) stops working immediately and the new
   poster must be printed and placed at the centre. */
export async function POST(request: Request) {
  const session = await getResumeSession();
  if (!session || session.role.toLowerCase() !== "admin")
    return NextResponse.json({ error: "Admin login required." }, { status: 401 });
  const db = attendanceDb();
  if (!db) return NextResponse.json({ error: "Attendance database is not configured." }, { status: 503 });

  let rotate = false;
  try {
    const body = await request.json();
    rotate = body?.rotate === true;
  } catch { /* plain POST with no body = load current token */ }

  const { data: settings, error: readError } = await db.from("staff_attendance_settings")
    .select("office_latitude, office_longitude, permanent_qr_token, permanent_qr_token_hash")
    .eq("id", true).single();
  if (readError || !settings)
    return NextResponse.json({ error: "Attendance settings are unavailable. Apply the permanent QR migration." }, { status: 503 });
  if (settings.office_latitude == null || settings.office_longitude == null)
    return NextResponse.json({ error: "First capture and save the office GPS location." }, { status: 400 });

  let token: string = settings.permanent_qr_token;
  let rotated = false;
  if (rotate || !token || !settings.permanent_qr_token_hash) {
    token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const { error } = await db.from("staff_attendance_settings").update({
      permanent_qr_token: token,
      permanent_qr_token_hash: tokenHash,
      updated_at: new Date().toISOString(),
    }).eq("id", true);
    if (error)
      return NextResponse.json({ error: "Unable to create permanent QR. Apply the latest migration." }, { status: 503 });
    rotated = rotate;
  }
  return NextResponse.json({ token, permanent: true, rotated });
}
