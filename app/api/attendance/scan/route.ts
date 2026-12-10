import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}
function keralaParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", year: "numeric", month: "2-digit", day: "2-digit", hourCycle: "h23" }).formatToParts(date);
  return Object.fromEntries(parts.map(p => [p.type, p.value]));
}
function today() { const p = keralaParts(); return p.year + "-" + p.month + "-" + p.day; }
function minutesNow() { const p = keralaParts(); return Number(p.hour) * 60 + Number(p.minute); }
function timeLabel(value: string | null) {
  if (!value) return "--";
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: true }).format(new Date(value));
}
function distanceMeters(a: number, b: number, c: number, d: number) {
  const rad = (n: number) => n * Math.PI / 180;
  const x = rad(c-a), y = rad(d-b);
  const h = Math.sin(x/2)**2 + Math.cos(rad(a))*Math.cos(rad(c))*Math.sin(y/2)**2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1-h));
}
function present(row: any) {
  return {
    id: row.id, staffName: row.staff_name, role: row.staff_role, date: row.attendance_date,
    timestamp: row.login_at, loginTime: timeLabel(row.login_at), logoutTime: timeLabel(row.logout_at),
    lateMinutes: Number(row.late_minutes || 0), earlyLogoutMinutes: Number(row.early_logout_minutes || 0),
    loginStatus: row.login_status, logoutStatus: row.logout_status, source: row.source,
  };
}
async function validateToken(client: any, token: string) {
  if (!token || token.length < 20) return false;
  const hash = createHash("sha256").update(token).digest("hex");
  const { data } = await client.from("staff_attendance_settings").select("permanent_qr_token_hash").eq("id", true).single();
  return Boolean(data?.permanent_qr_token_hash && data.permanent_qr_token_hash === hash);
}
export async function GET(request: Request) {
  const client = db();
  if (!client) return NextResponse.json({ error: "Attendance database is not configured." }, { status: 503 });
  const staffId = new URL(request.url).searchParams.get("staffId") || "";
  if (!staffId) return NextResponse.json({ error: "Select your name." }, { status: 400 });
  const { data: staff } = await client.from("staff").select("id").eq("id", staffId).maybeSingle();
  if (!staff) return NextResponse.json({ error: "Invalid staff member." }, { status: 400 });
  const { data, error } = await client.from("staff_attendance").select("*").eq("staff_key", staffId).eq("attendance_date", today()).maybeSingle();
  if (error) return NextResponse.json({ error: "Unable to load today's attendance." }, { status: 503 });
  return NextResponse.json({ attendance: data ? present(data) : null });
}
export async function POST(request: Request) {
  const client = db();
  if (!client) return NextResponse.json({ error: "Attendance database is not configured." }, { status: 503 });
  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const staffId = String(body.staffId || ""), token = String(body.token || ""), action = String(body.action || "");
  const lat = Number(body.latitude), lng = Number(body.longitude), accuracy = Number(body.accuracy);
  if (!staffId || !["login", "logout"].includes(action)) return NextResponse.json({ error: "Choose Login or Logout." }, { status: 400 });
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(accuracy)) return NextResponse.json({ error: "Allow location access to mark attendance." }, { status: 400 });
  if (!(await validateToken(client, token))) return NextResponse.json({ error: "ഓഫീസിൽ സ്ഥാപിച്ചിരിക്കുന്ന ശരിയായ Attendance QR Code സ്കാൻ ചെയ്യുക." }, { status: 403 });
  const { data: settings } = await client.from("staff_attendance_settings").select("*").eq("id", true).single();
  if (!settings || settings.office_latitude == null || settings.office_longitude == null) return NextResponse.json({ error: "Office location is not configured. Contact the administrator." }, { status: 503 });
  const distance = distanceMeters(lat, lng, Number(settings.office_latitude), Number(settings.office_longitude));
  const radius = Number(settings.radius_meters || 50);
  if (accuracy > Math.max(radius, 100) || distance > radius) return NextResponse.json({ error: "നിങ്ങൾ നിശ്ചയിച്ചിട്ടുള്ള ഓഫീസ് ലൊക്കേഷനിൽ അല്ല. ഓഫീസിൽ എത്തിയശേഷം Attendance Mark ചെയ്യുക." }, { status: 403 });
  const { data: staff, error: staffError } = await client.from("staff").select("id, name, role").eq("id", staffId).maybeSingle();
  if (staffError || !staff) return NextResponse.json({ error: "Please select a valid staff name." }, { status: 400 });
  const date = today(), now = new Date(), currentMinutes = minutesNow();
  const opening = String(settings.opening_time || "10:00").split(":").map(Number);
  const closing = String(settings.closing_time || "17:30").split(":").map(Number);
  const openingMinutes = opening[0]*60 + opening[1], closingMinutes = closing[0]*60 + closing[1];
  const { data: existing, error: lookupError } = await client.from("staff_attendance").select("*").eq("staff_key", staffId).eq("attendance_date", date).maybeSingle();
  if (lookupError) return NextResponse.json({ error: "Unable to read today's attendance." }, { status: 503 });
  if (action === "login") {
    if (existing) return NextResponse.json({ success: true, alreadyDone: true, attendance: present(existing) });
    const lateMinutes = Math.max(0, currentMinutes - openingMinutes);
    const { data, error } = await client.from("staff_attendance").insert({
      staff_key: String(staff.id), staff_name: String(staff.name), staff_role: String(staff.role || "staff"),
      attendance_date: date, login_at: now.toISOString(), source: "qr",
      late_minutes: lateMinutes, login_status: lateMinutes ? "late" : "on_time",
      login_latitude: lat, login_longitude: lng,
    }).select("*").single();
    if (error) {
      if (error.code === "23505") return NextResponse.json({ error: "Login already recorded today. Scan again to logout." }, { status: 409 });
      return NextResponse.json({ error: "Could not save login time." }, { status: 503 });
    }
    return NextResponse.json({ success: true, attendance: present(data) });
  }
  if (!existing) return NextResponse.json({ error: "Please complete Login before Logout." }, { status: 409 });
  if (existing.logout_at) return NextResponse.json({ success: true, alreadyDone: true, attendance: present(existing) });
  const earlyMinutes = Math.max(0, closingMinutes - currentMinutes);
  const { data, error } = await client.from("staff_attendance").update({
    logout_at: now.toISOString(), early_logout_minutes: earlyMinutes,
    logout_status: earlyMinutes ? "early" : "on_time",
    logout_latitude: lat, logout_longitude: lng,
  }).eq("id", existing.id).is("logout_at", null).select("*").single();
  if (error) return NextResponse.json({ error: "Could not save logout time." }, { status: 503 });
  return NextResponse.json({ success: true, attendance: present(data) });
}
