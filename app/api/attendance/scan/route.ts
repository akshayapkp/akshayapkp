import { NextResponse } from "next/server";
import {
  earlyLogoutMinutes,
  geofenceDecision,
  haversineMeters,
  lateMinutes,
  parseTimeToMinutes,
} from "@/lib/attendance-core";
import {
  INVALID_QR_ERROR,
  attendanceDb,
  deviceCookieHeader,
  deviceLockedStaffId,
  isValidQrToken,
  makeDeviceCookieValue,
  minutesNowInKerala,
  presentAttendance,
  todayInKerala,
} from "@/lib/attendance-server";

export const runtime = "nodejs";

/* Today's status for one staff member. Requires the office QR token —
   without it this used to leak anyone's attendance to the open internet. */
export async function GET(request: Request) {
  const db = attendanceDb();
  if (!db) return NextResponse.json({ error: "Attendance database is not configured." }, { status: 503 });
  const params = new URL(request.url).searchParams;
  const staffId = params.get("staffId") || "";
  const token = params.get("token") || "";
  if (!(await isValidQrToken(db, token)))
    return NextResponse.json({ error: INVALID_QR_ERROR, code: "invalid_token" }, { status: 403 });
  if (!staffId) return NextResponse.json({ error: "Select your name." }, { status: 400 });
  const { data: staff } = await db.from("staff").select("id").eq("id", staffId).maybeSingle();
  if (!staff) return NextResponse.json({ error: "Invalid staff member." }, { status: 400 });
  const { data, error } = await db.from("staff_attendance").select("*")
    .eq("staff_key", staffId).eq("attendance_date", todayInKerala()).maybeSingle();
  if (error) return NextResponse.json({ error: "Unable to load today's attendance." }, { status: 503 });
  return NextResponse.json({ attendance: data ? presentAttendance(data) : null });
}

/* Mark LOGIN/LOGOUT. The ONLY QR marking path: valid office QR token +
   server-side GPS geofence are both mandatory. */
export async function POST(request: Request) {
  const db = attendanceDb();
  if (!db) return NextResponse.json({ error: "Attendance database is not configured." }, { status: 503 });
  let body: any;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const staffId = String(body.staffId || "");
  const token = String(body.token || "");
  const action = String(body.action || "");
  const lat = Number(body.latitude);
  const lng = Number(body.longitude);
  const accuracy = Number(body.accuracy);
  if (!staffId || !["login", "logout"].includes(action))
    return NextResponse.json({ error: "Choose Login or Logout." }, { status: 400 });
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 ||
      !Number.isFinite(lng) || lng < -180 || lng > 180 ||
      !Number.isFinite(accuracy) || accuracy < 0)
    return NextResponse.json(
      { error: "ലൊക്കേഷൻ ലഭിച്ചില്ല. Location അനുവദിച്ച് വീണ്ടും ശ്രമിക്കുക. (Allow location access and try again.)", code: "gps" },
      { status: 400 });
  if (!(await isValidQrToken(db, token)))
    return NextResponse.json({ error: INVALID_QR_ERROR, code: "invalid_token" }, { status: 403 });

  const lockedStaffId = await deviceLockedStaffId(db, request);
  if (lockedStaffId && lockedStaffId !== staffId)
    return NextResponse.json(
      { error: "ഈ ഫോൺ മറ്റൊരു സ്റ്റാഫിനായി lock ചെയ്തിരിക്കുന്നു. മാറ്റാൻ Admin PIN വേണം. (This phone is locked to another staff member — admin PIN required to change.)", code: "device_locked" },
      { status: 403 });

  const { data: settings } = await db.from("staff_attendance_settings")
    .select("office_latitude, office_longitude, radius_meters, opening_time, closing_time")
    .eq("id", true).single();
  if (!settings || settings.office_latitude == null || settings.office_longitude == null)
    return NextResponse.json(
      { error: "Office location is not configured. Contact the administrator.", code: "not_configured" },
      { status: 503 });

  const decision = geofenceDecision({
    distanceMeters: haversineMeters(lat, lng, Number(settings.office_latitude), Number(settings.office_longitude)),
    accuracyMeters: accuracy,
    radiusMeters: Number(settings.radius_meters || 25),
  });
  if (!decision.allowed) {
    const error = decision.code === "low_accuracy"
      ? `GPS കൃത്യത കുറവാണ് (ഏകദേശം ${decision.accuracyMeters} മീറ്റർ). പ്രവേശന കവാടത്തിനോ ജനലിനോ അടുത്ത് നിന്ന് വീണ്ടും ശ്രമിക്കുക. (GPS accuracy is low — move near the entrance/window and retry.)`
      : `നിങ്ങൾ സെന്ററിൽ നിന്ന് ഏകദേശം ${decision.distanceMeters} മീറ്റർ അകലെയാണ്. സെന്ററിനുള്ളിൽ എത്തിയശേഷം മാത്രം Attendance മാർക്ക് ചെയ്യുക. (You are about ${decision.distanceMeters} m from the centre — attendance works only inside the centre.)`;
    return NextResponse.json(
      { error, code: decision.code, distanceMeters: decision.distanceMeters,
        accuracyMeters: decision.accuracyMeters, radiusMeters: decision.radiusMeters },
      { status: 403 });
  }

  const { data: staff, error: staffError } = await db.from("staff")
    .select("id, name, role").eq("id", staffId).maybeSingle();
  if (staffError || !staff)
    return NextResponse.json({ error: "Please select a valid staff name." }, { status: 400 });

  const withDeviceCookie = async (payload: Record<string, unknown>) => {
    const res = NextResponse.json(payload);
    const value = await makeDeviceCookieValue(db, staffId);
    if (value) res.headers.set("Set-Cookie", deviceCookieHeader(value));
    return res;
  };

  const date = todayInKerala();
  const now = new Date();
  const currentMinutes = minutesNowInKerala();
  const openingMinutes = parseTimeToMinutes(settings.opening_time) ?? 10 * 60;
  const closingMinutes = parseTimeToMinutes(settings.closing_time) ?? 17 * 60 + 30;

  const { data: existing, error: lookupError } = await db.from("staff_attendance")
    .select("*").eq("staff_key", staffId).eq("attendance_date", date).maybeSingle();
  if (lookupError)
    return NextResponse.json({ error: "Unable to read today's attendance." }, { status: 503 });

  if (action === "login") {
    if (existing)
      return withDeviceCookie({ success: true, alreadyDone: true, attendance: presentAttendance(existing) });
    const late = lateMinutes(currentMinutes, openingMinutes);
    const { data, error } = await db.from("staff_attendance").insert({
      staff_key: String(staff.id), staff_name: String(staff.name),
      staff_role: String(staff.role || "staff"), attendance_date: date,
      login_at: now.toISOString(), source: "qr", late_minutes: late,
      login_status: late ? "late" : "on_time", login_latitude: lat, login_longitude: lng,
    }).select("*").single();
    if (error) {
      if (error.code === "23505")
        return NextResponse.json({ error: "Login already recorded today. Scan again to logout." }, { status: 409 });
      return NextResponse.json({ error: "Could not save login time." }, { status: 503 });
    }
    return withDeviceCookie({ success: true, attendance: presentAttendance(data) });
  }

  if (!existing)
    return NextResponse.json({ error: "ആദ്യം Login ചെയ്യുക. (Please complete Login before Logout.)" }, { status: 409 });
  if (existing.logout_at)
    return withDeviceCookie({ success: true, alreadyDone: true, attendance: presentAttendance(existing) });
  const early = earlyLogoutMinutes(currentMinutes, closingMinutes);
  const { data, error } = await db.from("staff_attendance").update({
    logout_at: now.toISOString(), early_logout_minutes: early,
    logout_status: early ? "early" : "on_time", logout_latitude: lat, logout_longitude: lng,
  }).eq("id", existing.id).is("logout_at", null).select("*").single();
  if (error) return NextResponse.json({ error: "Could not save logout time." }, { status: 503 });
  return withDeviceCookie({ success: true, attendance: presentAttendance(data) });
}
