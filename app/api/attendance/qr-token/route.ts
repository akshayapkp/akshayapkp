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
  const { data: settings } = await db.from("staff_attendance_settings").select("qr_validity_seconds").eq("id", true).single();
  const seconds = Number(settings?.qr_validity_seconds || 60);
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + seconds * 1000).toISOString();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const { error } = await db.from("staff_attendance_qr_tokens").insert({ token_hash: tokenHash, expires_at: expiresAt, created_by: session.username });
  if (error) return NextResponse.json({ error: "Unable to create a rotating QR token. Apply the latest migration." }, { status: 503 });
  return NextResponse.json({ token, expiresAt, validForSeconds: seconds });
}
