import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
export const runtime = "nodejs";
export async function GET() {
  const session = await getResumeSession();
  if (!session || session.role.toLowerCase() !== "admin") return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  try {
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
    const { data, error } = await db.from("google_drive_backup_connection").select("google_email,last_backup_at").eq("id", true).maybeSingle();
    if (error) throw error;
    return NextResponse.json({ connected: !!data, email: data?.google_email || null, lastBackupAt: data?.last_backup_at || null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Google Drive status unavailable. Apply the migration first." }, { status: 503 });
  }
}
