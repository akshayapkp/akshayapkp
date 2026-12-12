import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HOMEPAGE_ROW_ID = 999998;
const LEGACY_ROW_ID = 999999;

async function adminContext() {
  const session = await getResumeSession();
  if (!session) return { response: NextResponse.json({ error: "Please sign in again." }, { status: 401 }) };
  if (String(session.role).toLowerCase() !== "admin") return { response: NextResponse.json({ error: "Admin access required." }, { status: 403 }) };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { response: NextResponse.json({ error: "Homepage settings database is not configured." }, { status: 503 }) };
  return { db: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) };
}

export async function GET() {
  const auth = await adminContext();
  if ("response" in auth) return auth.response;
  try {
    const { data: primary, error: primaryError } = await auth.db.from("feature_permissions").select("permissions,updated_at").eq("id", HOMEPAGE_ROW_ID).maybeSingle();
    if (primaryError) throw primaryError;
    let permissions = primary?.permissions;
    if (!permissions) {
      const { data: legacy, error } = await auth.db.from("feature_permissions").select("permissions,updated_at").eq("id", LEGACY_ROW_ID).maybeSingle();
      if (error) throw error;
      permissions = legacy?.permissions;
    }
    return NextResponse.json({ homepageSettings: permissions?.data?.homepageSettings ?? null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[homepage-settings] GET failed:", error);
    return NextResponse.json({ error: "Could not load homepage settings." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await adminContext();
  if ("response" in auth) return auth.response;
  try {
    const body = await request.json();
    const settings = body?.homepageSettings;
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
      return NextResponse.json({ error: "Invalid homepage settings." }, { status: 400 });
    }
    const { data: existing, error: readError } = await auth.db.from("feature_permissions").select("permissions").eq("id", HOMEPAGE_ROW_ID).maybeSingle();
    if (readError) throw readError;
    let currentPermissions = existing?.permissions;
    if (!currentPermissions) {
      const { data: legacy, error: legacyError } = await auth.db.from("feature_permissions").select("permissions").eq("id", LEGACY_ROW_ID).maybeSingle();
      if (legacyError) throw legacyError;
      currentPermissions = legacy?.permissions;
    }
    const permissions = currentPermissions && typeof currentPermissions === "object" ? currentPermissions : { storageKey: "__smart_akshaya_shared_storage__", data: {} };
    const updated = { ...permissions, data: { ...(permissions.data || {}), homepageSettings: settings } };
    const { error } = await auth.db.from("feature_permissions").upsert(
      { id: HOMEPAGE_ROW_ID, permissions: updated, updated_at: new Date().toISOString() },
      { onConflict: "id" }
    );
    if (error) throw error;
    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[homepage-settings] PUT failed:", error);
    return NextResponse.json({ error: "Could not save homepage settings." }, { status: 500 });
  }
}
