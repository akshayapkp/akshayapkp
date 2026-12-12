import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const ROW_ID = 999999;
const STORAGE_KEY = "__smart_akshaya_shared_storage__";

function safeErrorDetail(error: unknown) {
  if (error && typeof error === "object") {
    const e = error as Record<string, unknown>;
    const info: Record<string, string> = {};
    for (const field of ["message", "code", "details", "hint", "status", "statusCode"]) {
      const value = e[field];
      if (value !== undefined && value !== null && String(value)) info[field] = String(value).slice(0, 500);
    }
    if (Object.keys(info).length) return info;
    try { return JSON.parse(JSON.stringify(error)); } catch { return { message: "Unknown database error object" }; }
  }
  return { message: String(error) };
}

async function context() {
  let session;
  try { session = await getResumeSession(); }
  catch (error) {
    console.error("[settings-api] Session check failed:", error);
    return { response: NextResponse.json({ error: "Login session could not be verified. Check RESUME_SESSION_SECRET and sign in again." }, { status: 503 }) };
  }
  if (!session) return { response: NextResponse.json({ error: "Please sign in again." }, { status: 401 }) };
  if (String(session.role).toLowerCase() !== "admin") return { response: NextResponse.json({ error: "Admin access required." }, { status: 403 }) };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { response: NextResponse.json({ error: "Settings database is not configured." }, { status: 503 }) };
  return { db: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) };
}

export async function GET() {
  const auth = await context();
  if ("response" in auth) return auth.response;
  const { data, error } = await auth.db.from("feature_permissions").select("permissions,updated_at").eq("id", ROW_ID).maybeSingle();
  if (error) {
    console.error("[admin-settings] GET failed:", error);
    const detail = safeErrorDetail(error);
    return NextResponse.json({ error: "Settings read failed.", diagnostic: detail }, { status: 500 });
  }
  return NextResponse.json({ data: data?.permissions?.data ?? {}, updatedAt: data?.updated_at ?? null }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
  const auth = await context();
  if ("response" in auth) return auth.response;
  try {
    const body = await request.json();
    const patch = body?.data;
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) return NextResponse.json({ error: "Invalid settings data." }, { status: 400 });
    const { data: existing, error: readError } = await auth.db.from("feature_permissions").select("permissions").eq("id", ROW_ID).maybeSingle();
    if (readError) throw readError;
    const current = existing?.permissions && typeof existing.permissions === "object" ? existing.permissions : { storageKey: STORAGE_KEY, data: {} };
    const updated = { ...current, data: { ...(current.data || {}), ...patch } };
    const { error } = await auth.db.from("feature_permissions").upsert({ id: ROW_ID, permissions: updated, updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error) throw error;
    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[admin-settings] PUT failed:", error);
    const detail = safeErrorDetail(error);
    return NextResponse.json({ error: "Settings save failed.", diagnostic: detail }, { status: 500 });
  }
}
