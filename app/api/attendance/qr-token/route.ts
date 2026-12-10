import { NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export async function POST() {
  const session = await getResumeSession();
  if (!session || session.role.toLowerCase() !== "admin") return NextResponse.json({ error: "Admin login required." }, { status: 401 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "Attendance database is not configured." }, { status: 503 });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: settings, error: readError } = await db.from("staff_attendance_settings")
    .select("office_latitude, office_longitude, permanent_qr_token, permanent_qr_token_hash").eq("id", true).single();
  if (readError || !settings) return NextResponse.json({ error: "Attendance settings are unavailable. Apply the permanent QR migration." }, { status: 503 });
  if (settings.office_latitude == null || settings.office_longitude == null)
    return NextResponse.json({ error: "First capture and save the office GPS location." }, { status: 400 });
  let token = settings.permanent_qr_token;
  if (!token || !settings.permanent_qr_token_hash) {
    token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const { error } = await db.from("staff_attendance_settings").update({
      permanent_qr_token: token, permanent_qr_token_hash: tokenHash, updated_at: new Date().toISOString()
    }).eq("id", true);
    if (error) return NextResponse.json({ error: "Unable to create permanent QR. Apply the latest migration." }, { status: 503 });
  }
  return NextResponse.json({ token, permanent: true });
}
