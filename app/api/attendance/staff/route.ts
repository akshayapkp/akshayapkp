import { NextResponse } from "next/server";
import { INVALID_QR_ERROR, attendanceDb, deviceLockedStaffId, isValidQrToken } from "@/lib/attendance-server";

export const runtime = "nodejs";

/* Staff names for the QR scan screen. Requires the office QR token so the
   staff list is not enumerable from the open internet. Only id + name are
   exposed — no contact, salary or login fields. */
export async function GET(request: Request) {
  const db = attendanceDb();
  if (!db) return NextResponse.json({ error: "Staff directory is not configured." }, { status: 503 });
  const token = new URL(request.url).searchParams.get("token") || "";
  if (!(await isValidQrToken(db, token)))
    return NextResponse.json({ error: INVALID_QR_ERROR, code: "invalid_token" }, { status: 403 });
  const { data, error } = await db.from("staff")
    .select("id, staff_id, name")
    .order("created_at", { ascending: true });
  if (error) {
    console.error("[attendance-staff-api] GET failed", error.code, error.message);
    return NextResponse.json({ error: "Unable to load staff names." }, { status: 503 });
  }
  const staff = (data ?? [])
    .filter((item: any) => String(item.name ?? "").trim())
    .map((item: any) => ({
      id: String(item.id),
      staffId: String(item.staff_id ?? ""),
      name: String(item.name).trim(),
    }));
  const deviceStaffId = await deviceLockedStaffId(db, request);
  return NextResponse.json({
    staff,
    deviceStaffId: deviceStaffId && staff.some((x) => x.id === deviceStaffId) ? deviceStaffId : null,
  });
}
