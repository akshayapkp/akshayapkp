import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";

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
    lateMinutes: Number(row.late_minutes || 0),
    earlyLogoutMinutes: Number(row.early_logout_minutes || 0),
    loginStatus: row.login_status || "on_time",
    logoutStatus: row.logout_status || (row.logout_at ? "on_time" : "pending"),
  };
}

// The public QR screen only receives the staff choices needed for its dropdown.
// No passwords, contact information, or salary fields are exposed.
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

export async function POST(request: Request) {
  const db = database();
  if (!db) return NextResponse.json({ error: "Attendance database is not configured." }, { status: 503 });

  let body: any = {};
  try { body = await request.json(); } catch {}
  const requestedStaffId = String(body?.staffId ?? "").trim();
  let staffKey = "";
  let staffName = "";
  let staffRole = "staff";

  if (requestedStaffId) {
    // QR attendance deliberately does not require a staff login. The chosen ID
    // is checked against the staff table, and only public profile fields are used.
    const { data: staff, error } = await db.from("staff")
      .select("id, staff_id, name, role")
      .eq("id", requestedStaffId)
      .maybeSingle();
    if (error) {
      console.error("[attendance-api] staff lookup failed", error.code, error.message);
      return NextResponse.json({ error: "Unable to verify the selected staff member." }, { status: 503 });
    }
    if (!staff) return NextResponse.json({ error: "Please select a valid staff name." }, { status: 400 });
    staffKey = String(staff.id);
    staffName = String(staff.name);
    staffRole = String(staff.role || "staff");
  } else {
    // Keep the existing signed-in dashboard attendance button working.
    const session = await getResumeSession();
    if (!session) return NextResponse.json({ error: "Select your name before marking attendance." }, { status: 400 });
    const normalizedName = session.username.trim().replace(/\s+/g, " ").toLowerCase();
    const { data: staff } = await db.from("staff").select("id, name, role")
      .ilike("name", session.username).maybeSingle();
    staffKey = staff?.id ? String(staff.id) : normalizedName;
    staffName = String(staff?.name || session.username);
    staffRole = String(staff?.role || session.role);
  }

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

  const { data, error } = await db.from("staff_attendance").insert({
    staff_key: staffKey,
    staff_name: staffName,
    staff_role: staffRole,
    attendance_date: attendanceDate,
    login_at: new Date().toISOString(),
    source: requestedStaffId ? "qr" : "dashboard",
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
