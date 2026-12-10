import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return NextResponse.json({ error: "Staff directory is not configured." }, { status: 503 });
  }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.from("staff")
    .select("id, staff_id, name")
    .order("created_at", { ascending: true });
  if (error) {
    console.error("[attendance-staff-api] GET failed", error.code, error.message);
    return NextResponse.json({ error: "Unable to load staff names." }, { status: 503 });
  }
  const staff = (data ?? [])
    .filter((item: any) => String(item.name ?? "").trim())
    .map((item: any) => ({
      id: String(item.id),
      staffId: String(item.staff_id ?? ""),
      name: String(item.name).trim(),
    }));
  return NextResponse.json({ staff });
}
