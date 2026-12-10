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
  const radius = Number(body.radiusMeters ?? 50);
  const opening = String(body.openingTime ?? "10:00");
  const closing = String(body.closingTime ?? "17:30");
  const qrSeconds = Number(body.qrValiditySeconds ?? 60);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180)
    return NextResponse.json({ error: "Capture the office location before saving." }, { status: 400 });
  if (!Number.isInteger(radius) || radius < 20 || radius > 500 || !/^([01]\\d|2[0-3]):[0-5]\\d$/.test(opening) || !/^([01]\\d|2[0-3]):[0-5]\\d$/.test(closing) || ![30,60,90,120,180,300].includes(qrSeconds))
    return NextResponse.json({ error: "Check the radius, office times and QR expiry." }, { status: 400 });
  const { data, error } = await client.from("staff_attendance_settings").upsert({
    id: true, office_latitude: lat, office_longitude: lng, radius_meters: radius,
    opening_time: opening, closing_time: closing, qr_validity_seconds: qrSeconds, updated_at: new Date().toISOString(),
  }).select().single();
  if (error) return NextResponse.json({ error: "Unable to save attendance settings." }, { status: 503 });
  return NextResponse.json({ success: true, settings: data });
}
