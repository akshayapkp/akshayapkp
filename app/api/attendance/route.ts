import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
import {
  DEFAULT_OPENING_MINUTES,
  effectiveLateMinutes,
  istNowParts,
  lateMinutes,
  parseTimeToMinutes,
} from "@/lib/attendance-core";

export const runtime = "nodejs";

function database() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function todayInKerala() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function formatTime(value: string | null) {
  if (!value) return "--";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(value));
}

function present(row: any) {
  return {
    id: row.id,
    staffName: row.staff_name,
    role: row.staff_role,
    timestamp: row.login_at,
    loginTime: formatTime(row.login_at),
    logoutTime: formatTime(row.logout_at),
    date: row.attendance_date,
    source: row.source,
    lateMinutes: effectiveLateMinutes(row),
    earlyLogoutMinutes: Number(row.early_logout_minutes || 0),
    loginStatus: effectiveLateMinutes(row) > 0 ? "late" : (row.login_status || "on_time"),
    logoutStatus: row.logout_status || (row.logout_at ? "on_time" : "pending"),
  };
}

// Attendance records for the signed-in dashboard. Admin sees everyone,
// a staff login sees only their own rows.
export async function GET() {
  const session = await getResumeSession();
  if (!session) {
    return NextResponse.json({ error: "Please log in to view attendance records." }, { status: 401 });
  }
  const db = database();
  if (!db) return NextResponse.json({ error: "Attendance database is not configured." }, { status: 503 });

  const normalizedName = session.username.trim().replace(/\s+/g, " ").toLowerCase();
  let query = db.from("staff_attendance").select("*")
    .order("attendance_date", { ascending: false })
    .order("login_at", { ascending: false });
  if (session.role.toLowerCase() !== "admin") {
    const { data: staff } = await db.from("staff").select("id")
      .ilike("name", session.username).maybeSingle();
    const allowedKeys = [normalizedName, staff?.id ? String(staff.id) : ""].filter(Boolean);
    query = query.in("staff_key", allowedKeys);
  }
  const { data, error } = await query.limit(5000);
  if (error) {
    console.error("[attendance-api] GET failed", error.code, error.message);
    return NextResponse.json({ error: "Unable to load attendance records. Apply the attendance database migration first." }, { status: 503 });
  }
  return NextResponse.json({ attendance: (data ?? []).map(present) });
}

/* Signed-in dashboard marking only (own attendance). QR attendance must go
   through POST /api/attendance/scan, which requires the office QR token and
   passes the server GPS geofence. There is deliberately NO staffId path
   here: the old unauthenticated { staffId } POST let anyone mark anyone's
   attendance from anywhere, bypassing the centre-only rule entirely. */
export async function POST(request: Request) {
  const session = await getResumeSession();
  if (!session)
    return NextResponse.json(
      { error: "Please log in, or scan the office Attendance QR at the centre.", code: "login_required" },
      { status: 401 }
    );
  let body: any = {};
  try { body = await request.json(); } catch {}
  if (body?.staffId)
    return NextResponse.json(
      { error: "QR attendance must be marked by scanning the office QR at the centre.", code: "use_qr_scan" },
      { status: 400 }
    );
  const db = database();
  if (!db) return NextResponse.json({ error: "Attendance database is not configured." }, { status: 503 });

  const normalizedName = session.username.trim().replace(/\s+/g, " ").toLowerCase();
  const { data: staff } = await db.from("staff").select("id, name, role")
    .ilike("name", session.username).maybeSingle();
  const staffKey = staff?.id ? String(staff.id) : normalizedName;
  const staffName = String(staff?.name || session.username);
  const staffRole = String(staff?.role || session.role);

  const attendanceDate = todayInKerala();
  const { data: existing, error: lookupError } = await db.from("staff_attendance")
    .select("*").eq("staff_key", staffKey).eq("attendance_date", attendanceDate).maybeSingle();
  if (lookupError) {
    console.error("[attendance-api] lookup failed", lookupError.code, lookupError.message);
    return NextResponse.json({ error: "Attendance database is not ready. Apply the attendance migration." }, { status: 503 });
  }
  if (existing) {
    return NextResponse.json({ success: true, alreadyMarked: true, attendance: present(existing) });
  }

  // Record late minutes exactly like QR punch: minutes past the
  // configured opening time (default 10:00 IST), in IST regardless of
  // the server/device timezone. Previously dashboard punch stored 0,
  // so salary late deduction never applied to it.
  const { data: settings } = await db.from("staff_attendance_settings")
    .select("opening_time").eq("id", true).maybeSingle();
  const openingMinutes =
    parseTimeToMinutes(settings?.opening_time) ?? DEFAULT_OPENING_MINUTES;
  const now = new Date();
  const late = lateMinutes(istNowParts(now).minutes, openingMinutes);

  const { data, error } = await db.from("staff_attendance").insert({
    staff_key: staffKey,
    staff_name: staffName,
    staff_role: staffRole,
    attendance_date: attendanceDate,
    login_at: now.toISOString(),
    source: "dashboard",
    late_minutes: late,
    login_status: late ? "late" : "on_time",
  }).select("*").single();

  if (error) {
    if (error.code === "23505") {
      const { data: duplicate } = await db.from("staff_attendance").select("*")
        .eq("staff_key", staffKey).eq("attendance_date", attendanceDate).maybeSingle();
      if (duplicate) return NextResponse.json({ success: true, alreadyMarked: true, attendance: present(duplicate) });
    }
    console.error("[attendance-api] insert failed", error.code, error.message);
    return NextResponse.json({ error: "Could not save attendance. Please try again." }, { status: 503 });
  }
  return NextResponse.json({ success: true, alreadyMarked: false, attendance: present(data) });
}

export async function PATCH() {
  const session = await getResumeSession();
  if (!session) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  const db = database();
  if (!db) return NextResponse.json({ error: "Attendance database is not configured." }, { status: 503 });
  const normalizedName = session.username.trim().replace(/\s+/g, " ").toLowerCase();
  const { data: staff } = await db.from("staff").select("id")
    .ilike("name", session.username).maybeSingle();
  const staffKey = staff?.id ? String(staff.id) : normalizedName;
  const { error } = await db.from("staff_attendance")
    .update({ logout_at: new Date().toISOString() })
    .eq("staff_key", staffKey)
    .eq("attendance_date", todayInKerala())
    .is("logout_at", null);
  if (error) {
    console.error("[attendance-api] logout update failed", error.code, error.message);
    return NextResponse.json({ error: "Unable to update attendance logout time." }, { status: 503 });
  }
  return NextResponse.json({ success: true });
}
