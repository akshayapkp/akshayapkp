import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const STORAGE_KEY = "admin-settings";
const RECORD_ID = "website-service";

function safeErrorDetail(error: unknown) {
  if (error && typeof error === "object") {
    const e = error as Record<string, unknown>;
    const info: Record<string, string> = {};
    for (const field of ["message", "code", "details", "hint"]) {
      const value = e[field];
      if (value !== undefined && value !== null && String(value)) info[field] = String(value).slice(0, 500);
    }
    if (Object.keys(info).length) return info;
    try { return JSON.parse(JSON.stringify(error)); } catch { return { message: "Unknown database error object" }; }
  }
  return { message: String(error) };
}

async function adminContext() {
  let session;
  try { session = await getResumeSession(); }
  catch (error) {
    console.error("[admin-settings] Session check failed:", error);
    return { response: NextResponse.json({ error: "Login session could not be verified. Please sign in again." }, { status: 503 }) };
  }
  if (!session) return { response: NextResponse.json({ error: "Please sign in again." }, { status: 401 }) };
  if (String(session.role).toLowerCase() !== "admin") return { response: NextResponse.json({ error: "Admin access required." }, { status: 403 }) };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { response: NextResponse.json({ error: "Settings database is not configured." }, { status: 503 }) };
  return { db: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }), session };
}

export async function GET() {
  // Customer homepage needs the public service catalogue; do not expose admin-only settings.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "Service catalogue is not configured." }, { status: 503 });
  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.from("akshaya_shared_records")
      .select("payload,updated_at")
      .eq("storage_key", STORAGE_KEY)
      .eq("record_id", RECORD_ID)
      .maybeSingle();
    if (error) throw error;
    return NextResponse.json({ data: data?.payload ?? {}, updatedAt: data?.updated_at ?? null }, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("[admin-settings] Public GET failed:", error);
    return NextResponse.json({ error: "Service catalogue read failed.", diagnostic: safeErrorDetail(error) }, { status: 500 });
  }
}
export async function PUT(request: Request) {
  const auth = await adminContext();
  if ("response" in auth) return auth.response;
  try {
    const body = await request.json();
    const patch = body?.data;
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) return NextResponse.json({ error: "Invalid settings data." }, { status: 400 });
    const { data: existing, error: readError } = await auth.db.from("akshaya_shared_records").select("payload").eq("storage_key", STORAGE_KEY).eq("record_id", RECORD_ID).maybeSingle();
    if (readError) throw readError;
    const current = existing?.payload && typeof existing.payload === "object" ? existing.payload : {};
    const updated = { ...current, ...patch };
    const { error } = await auth.db.from("akshaya_shared_records").upsert({
      storage_key: STORAGE_KEY,
      record_id: RECORD_ID,
      payload: updated,
      updated_at: new Date().toISOString(),
      updated_by: auth.session.username,
    }, { onConflict: "storage_key,record_id" });
    if (error) throw error;
    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[admin-settings] PUT failed:", error);
    return NextResponse.json({ error: "Settings save failed.", diagnostic: safeErrorDetail(error) }, { status: 500 });
  }
}
