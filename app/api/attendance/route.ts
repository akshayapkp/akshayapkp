import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";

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

async function attendanceContext() {
  const session = await getResumeSession();
  if (!session) {
    return { response: NextResponse.json({ error: "Please log in before marking attendance." }, { status: 401 }) };
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return { response: NextResponse.json({ error: "Attendance database is not configured." }, { status: 503 }) };
  }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const staffKey = session.username.trim().replace(/\\s+/g, " ").toLowerCase();
  return { session, db, staffKey };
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
  };
}

export async function GET() {
  const context = await attendanceContext();
  if ("response" in context) return context.response;
  const { session, db, staffKey } = context;
  let query = db.from("staff_attendance").select("*").order("attendance_date", { ascending: false }).order("login_at", { ascending: false });
  if (session.role.toLowerCase() !== "admin") query = query.eq("staff_key", staffKey);
  const { data, error } = await query.limit(5000);
  if (error) {
    console.error("[attendance-api] GET failed", error.code, error.message);
    return NextResponse.json({ error: "Unable to load attendance records. Apply the attendance database migration first." }, { status: 503 });
  }
  return NextResponse.json({ attendance: (data ?? []).map(present) });
}

export async function POST() {
  const context = await attendanceContext();
  if ("response" in context) return context.response;
  const { session, db, staffKey } = context;
  const attendanceDate = todayInKerala();
  const { data: existing, error: lookupError } = await db
    .from("staff_attendance")
    .select("*")
    .eq("staff_key", staffKey)
    .eq("attendance_date", attendanceDate)
    .maybeSingle();
  if (lookupError) {
    console.error("[attendance-api] lookup failed", lookupError.code, lookupError.message);
    return NextResponse.json({ error: "Attendance database is not ready. Apply the attendance migration." }, { status: 503 });
  }
  if (existing) {
    return NextResponse.json({ success: true, alreadyMarked: true, attendance: present(existing) });
  }

  const { data, error } = await db.from("staff_attendance").insert({
    staff_key: staffKey,
    staff_name: session.username,
    staff_role: session.role,
    attendance_date: attendanceDate,
    login_at: new Date().toISOString(),
    source: "qr",
  }).select("*").single();

  if (error) {
    // A simultaneous second scan can hit the unique constraint; return the first record.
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
  const context = await attendanceContext();
  if ("response" in context) return context.response;
  const { db, staffKey } = context;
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
