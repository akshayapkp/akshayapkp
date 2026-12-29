import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import {
  INVALID_QR_ERROR,
  attendanceDb,
  clearDeviceCookieHeader,
  hashDevicePin,
  isValidQrToken,
} from "@/lib/attendance-server";

export const runtime = "nodejs";

/* Change the staff member a phone is locked to. Requires the office QR
   token AND the admin device PIN (set by admin on the Attendance QR page;
   only its hash is stored). On success the device cookie is cleared so the
   phone can make a fresh one-time selection. */
export async function POST(request: Request) {
  const db = attendanceDb();
  if (!db) return NextResponse.json({ error: "Attendance database is not configured." }, { status: 503 });
  let body: any;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const token = String(body.token || "");
  const pin = String(body.pin || "");
  if (!(await isValidQrToken(db, token)))
    return NextResponse.json({ error: INVALID_QR_ERROR, code: "invalid_token" }, { status: 403 });
  const { data } = await db
    .from("staff_attendance_settings")
    .select("device_change_pin_hash")
    .eq("id", true)
    .single();
  const stored = String(data?.device_change_pin_hash || "");
  if (!stored)
    return NextResponse.json(
      { error: "Admin PIN set ചെയ്തിട്ടില്ല. Admin-നോട് Attendance QR page-ൽ PIN set ചെയ്യാൻ പറയുക. (Admin PIN not set yet — ask the admin to set it on the Attendance QR page.)", code: "pin_not_set" },
      { status: 409 });
  const given = hashDevicePin(pin);
  const a = Buffer.from(given, "utf8");
  const b = Buffer.from(stored, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b))
    return NextResponse.json(
      { error: "Admin PIN ശരിയല്ല. (Wrong admin PIN.)", code: "wrong_pin" },
      { status: 403 });
  const res = NextResponse.json({ success: true });
  res.headers.set("Set-Cookie", clearDeviceCookieHeader());
  return res;
}
