import { NextResponse } from "next/server";
import { attendanceDb, hashDevicePin } from "@/lib/attendance-server";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";

/* Admin sets/changes the device-change PIN (4-6 digits). Only the hash is
   stored; the PIN itself is never saved or returned. */
export async function POST(request: Request) {
  const session = await getResumeSession();
  if (!session || session.role.toLowerCase() !== "admin")
    return NextResponse.json({ error: "Admin login required." }, { status: 401 });
  const db = attendanceDb();
  if (!db) return NextResponse.json({ error: "Attendance database is not configured." }, { status: 503 });
  let body: any;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const pin = String(body.pin || "");
  if (!/^\d{4,6}$/.test(pin))
    return NextResponse.json({ error: "PIN must be 4 to 6 digits." }, { status: 400 });
  const { error } = await db
    .from("staff_attendance_settings")
    .update({ device_change_pin_hash: hashDevicePin(pin), updated_at: new Date().toISOString() })
    .eq("id", true);
  if (error)
    return NextResponse.json(
      { error: "Unable to save PIN. Apply the latest attendance migration first." },
      { status: 503 });
  return NextResponse.json({ success: true });
}
