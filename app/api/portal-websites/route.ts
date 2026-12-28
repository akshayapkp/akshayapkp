import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
import { sanitizePortalMaster } from "@/app/portal-websites/portalMaster";

/* Portal Websites master (portals, links, services, documents) stored
   in the existing akshaya_shared_records table — same mechanism as
   admin-settings / homepage-settings, so no new table or migration.
   Staff session required for both read and write (staff-only tool);
   any logged-in staff member may edit the master, updated_by is kept.
   Before the first save (or if the DB is unreachable) the client falls
   back to the built-in seed, so the tool always opens. */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const STORAGE_KEY = "portal-websites";
const RECORD_ID = "master";
const MAX_BYTES = 900_000;

async function staffContext() {
  let session;
  try {
    session = await getResumeSession();
  } catch (error) {
    console.error("[portal-websites] Session check failed:", error);
    return {
      response: NextResponse.json(
        { error: "Login session could not be verified. Please sign in again." },
        { status: 503 }
      ),
    };
  }
  if (!session)
    return { response: NextResponse.json({ error: "Please sign in again." }, { status: 401 }) };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    return {
      response: NextResponse.json({ error: "Settings database is not configured." }, { status: 503 }),
    };
  return {
    db: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }),
    session,
  };
}

export async function GET() {
  const auth = await staffContext();
  if ("response" in auth) return auth.response;
  try {
    const { data, error } = await auth.db
      .from("akshaya_shared_records")
      .select("payload,updated_at,updated_by")
      .eq("storage_key", STORAGE_KEY)
      .eq("record_id", RECORD_ID)
      .maybeSingle();
    if (error) throw error;
    const master = data?.payload ? sanitizePortalMaster(data.payload) : null;
    return NextResponse.json(
      { data: master, updatedAt: data?.updated_at ?? null, updatedBy: data?.updated_by ?? null },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    console.error("[portal-websites] GET failed:", error);
    return NextResponse.json({ error: "Portal master read failed." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await staffContext();
  if ("response" in auth) return auth.response;
  try {
    const text = await request.text();
    if (text.length > MAX_BYTES)
      return NextResponse.json({ error: "Portal master is too large." }, { status: 413 });
    const body = JSON.parse(text);
    const master = sanitizePortalMaster(body?.data);
    if (!master)
      return NextResponse.json({ error: "Invalid portal master data." }, { status: 400 });
    const { error } = await auth.db.from("akshaya_shared_records").upsert(
      {
        storage_key: STORAGE_KEY,
        record_id: RECORD_ID,
        payload: master,
        updated_at: new Date().toISOString(),
        updated_by: auth.session.username,
      },
      { onConflict: "storage_key,record_id" }
    );
    if (error) throw error;
    return NextResponse.json(
      { success: true, updatedBy: auth.session.username },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[portal-websites] PUT failed:", error);
    return NextResponse.json({ error: "Portal master save failed." }, { status: 500 });
  }
}
