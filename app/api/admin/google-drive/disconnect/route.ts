import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
export const runtime = "nodejs";
export async function POST() {
  const session = await getResumeSession();
  if (!session || session.role.toLowerCase() !== "admin") return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { error } = await db.from("google_drive_backup_connection").delete().eq("id", true);
  if (error) return NextResponse.json({ error: "Could not disconnect Google Drive." }, { status: 500 });
  return NextResponse.json({ success: true });
}
