import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
import {
  DEFAULT_RATES_SETTINGS,
  sanitizeRatesSettings,
  type HomepageRatesSettings,
} from "@/lib/homepage-rates-core";
import { getHomepageRates } from "@/lib/homepage-rates-server";

/* Homepage Gold/Currency/Weather rates (2026-12-31).
 * GET is public (customer homepage, signed-out; no personal data):
 * settings (on/off + admin Kerala board gold rate) + live rates from
 * free key-less sources, server-cached with stale fallback.
 * PUT is admin-only. Storage: existing akshaya_shared_records,
 * storage_key "homepage-rates" — no new SQL, mascot-settings pattern. */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const STORAGE_KEY = "homepage-rates";
const RECORD_ID = "settings";

function dbClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function readSettings(): Promise<HomepageRatesSettings> {
  const db = dbClient();
  if (!db) return DEFAULT_RATES_SETTINGS;
  try {
    const { data, error } = await db
      .from("akshaya_shared_records")
      .select("payload")
      .eq("storage_key", STORAGE_KEY)
      .eq("record_id", RECORD_ID)
      .maybeSingle();
    if (error) throw error;
    return sanitizeRatesSettings(data?.payload ?? DEFAULT_RATES_SETTINGS);
  } catch (error) {
    console.error("[homepage-rates] settings read failed:", error);
    return DEFAULT_RATES_SETTINGS;
  }
}

export async function GET() {
  const settings = await readSettings();
  if (!settings.enabled) {
    return NextResponse.json(
      { settings, rates: null },
      { headers: { "Cache-Control": "public, max-age=60" } }
    );
  }
  const rates = await getHomepageRates(settings).catch(() => null);
  return NextResponse.json(
    { settings, rates },
    { headers: { "Cache-Control": "public, max-age=300" } }
  );
}

export async function PUT(request: Request) {
  let session;
  try {
    session = await getResumeSession();
  } catch {
    return NextResponse.json({ error: "Login session could not be verified. Please sign in again." }, { status: 503 });
  }
  if (!session) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (String(session.role).toLowerCase() !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  const db = dbClient();
  if (!db) return NextResponse.json({ error: "Settings database is not configured." }, { status: 503 });
  try {
    const body = await request.json();
    const settings = sanitizeRatesSettings(body?.settings);
    /* Board rate is for one day only: stamp today (IST) if admin typed
     * a rate without a date, so it auto-expires to the estimate. */
    if ((settings.manualGoldPerGram > 0 || settings.manualGoldPerPavan > 0) && !settings.manualGoldDate) {
      settings.manualGoldDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    }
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
    return NextResponse.json({ success: true, settings }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[homepage-rates] PUT failed:", error);
    return NextResponse.json({ error: "Rates settings save failed." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
