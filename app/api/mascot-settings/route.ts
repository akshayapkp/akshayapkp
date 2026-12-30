import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
import {
  DEFAULT_MASCOT_SETTINGS,
  sanitizeMascotSettings,
} from "@/lib/mascot-buddy";

/* Mascot Buddy admin-common settings (2026-12-30).
 * Storage: existing akshaya_shared_records table, storage_key
 * "mascot-buddy", record_id "settings" — no new SQL, same pattern
 * as homepage-settings. GET is public (the customer homepage and
 * login page read character/times signed-out; the payload holds no
 * personal data). PUT is admin-only. When no row exists yet the
 * built-in defaults apply, so the mascot works before first save. */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const STORAGE_KEY = "mascot-buddy";
const RECORD_ID = "settings";

function dbClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET() {
  const db = dbClient();
  if (!db) {
    // Not configured (local dummy run): defaults keep her working.
    return NextResponse.json(
      { settings: DEFAULT_MASCOT_SETTINGS, configured: false },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }
  try {
    const { data, error } = await db
      .from("akshaya_shared_records")
      .select("payload,updated_at")
      .eq("storage_key", STORAGE_KEY)
      .eq("record_id", RECORD_ID)
      .maybeSingle();
    if (error) throw error;
    return NextResponse.json(
      {
        settings: sanitizeMascotSettings(data?.payload ?? DEFAULT_MASCOT_SETTINGS),
        updatedAt: data?.updated_at ?? null,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    console.error("[mascot-settings] Public GET failed:", error);
    return NextResponse.json(
      { settings: DEFAULT_MASCOT_SETTINGS, error: "Mascot settings read failed." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function PUT(request: Request) {
  let session;
  try {
    session = await getResumeSession();
  } catch (error) {
    console.error("[mascot-settings] Session check failed:", error);
    return NextResponse.json(
      { error: "Login session could not be verified. Please sign in again." },
      { status: 503 }
    );
  }
  if (!session) {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }
  if (String(session.role).toLowerCase() !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  const db = dbClient();
  if (!db) {
    return NextResponse.json(
      { error: "Mascot settings database is not configured." },
      { status: 503 }
    );
  }
  try {
    const body = await request.json();
    const settings = sanitizeMascotSettings(body?.settings);
    const { error } = await db.from("akshaya_shared_records").upsert(
      {
        storage_key: STORAGE_KEY,
        record_id: RECORD_ID,
        payload: settings,
        updated_at: new Date().toISOString(),
        updated_by: session.username,
      },
      { onConflict: "storage_key,record_id" }
    );
    if (error) throw error;
    return NextResponse.json(
      { success: true, settings },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[mascot-settings] PUT failed:", error);
    return NextResponse.json(
      { error: "Mascot settings save failed." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
