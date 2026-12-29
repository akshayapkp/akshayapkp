import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

export async function GET() {
  // Admin only: these settings include the exact office GPS coordinates,
  // which must never be readable without a login.
  const session = await getResumeSession();
  if (!session || session.role.toLowerCase() !== "admin")
    return NextResponse.json({ error: "Admin login required." }, { status: 401 });
  const client = db();
  if (!client) return NextResponse.json({ error: "Attendance database is not configured." }, { status: 503 });
  const { data, error } = await client.from("staff_attendance_settings")
    .select("office_latitude, office_longitude, radius_meters, opening_time, closing_time, qr_validity_seconds")
    .eq("id", true).single();
  if (error) return NextResponse.json({ error: "Attendance settings are unavailable. Apply the latest migration." }, { status: 503 });
  return NextResponse.json({ settings: data });
}

export async function PUT(request: Request) {
  const session = await getResumeSession();
  if (!session || session.role.toLowerCase() !== "admin") return NextResponse.json({ error: "Admin login required." }, { status: 401 });
  const client = db();
  if (!client) return NextResponse.json({ error: "Attendance database is not configured." }, { status: 503 });
  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid settings." }, { status: 400 }); }
  const lat = Number(body.latitude), lng = Number(body.longitude);
  const radius = Number(body.radiusMeters ?? 25);
  // HTML time inputs return HH:mm. Normalize values defensively in case
  // a browser/database supplies HH:mm:ss.
  const opening = String(body.openingTime ?? "10:00").trim().slice(0, 5);
  const closing = String(body.closingTime ?? "17:30").trim().slice(0, 5);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180)
    return NextResponse.json({ error: "GPS coordinates are missing or invalid. Capture the office location again." }, { status: 400 });
  const validTime = (value: string) => /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(value);
  if (!Number.isInteger(radius) || radius < 10 || radius > 100)
    return NextResponse.json({ error: "Office radius must be between 10 and 100 metres (25 recommended for this centre)." }, { status: 400 });
  if (!validTime(opening) || !validTime(closing))
    return NextResponse.json({ error: "Opening and closing time must be valid 24-hour times." }, { status: 400 });
  const { data, error } = await client.from("staff_attendance_settings").update({
    id: true, office_latitude: lat, office_longitude: lng, radius_meters: radius,
    opening_time: opening, closing_time: closing, updated_at: new Date().toISOString(),
  }).eq("id", true)
    .select("office_latitude, office_longitude, radius_meters, opening_time, closing_time, qr_validity_seconds")
    .single();
  if (error) return NextResponse.json({ error: "Unable to save attendance settings." }, { status: 503 });
  return NextResponse.json({ success: true, settings: data });
}
