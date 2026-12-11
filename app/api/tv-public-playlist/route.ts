import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public read-only TV playlist. Admin mutations remain protected by /api/tv-admin.
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return NextResponse.json({ active: false, advertisements: [], message: "TV display service is not configured." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    // Use the newest active display, matching the dashboard's default selected display.
    const { data: display, error: displayError } = await db
      .from("tv_displays")
      .select("id,display_name,is_active")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (displayError) throw displayError;
    if (!display) {
      return NextResponse.json({ active: false, advertisements: [] }, { headers: { "Cache-Control": "no-store" } });
    }

    const now = new Date().toISOString();
    const [{ data: savedSettings, error: settingsError }, { data: ads, error: adsError }] = await Promise.all([
      db.from("tv_display_settings").select("settings").eq("display_id", display.id).maybeSingle(),
      db.from("tv_advertisements")
        .select("id,title,subtitle,public_url,duration_seconds,sort_order")
        .eq("display_id", display.id)
        .eq("status", "active")
        .or("expires_at.is.null,expires_at.gt." + now)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
    ]);
    if (settingsError) throw settingsError;
    if (adsError) throw adsError;

    await db.from("tv_displays").update({ last_seen_at: now }).eq("id", display.id);

    return NextResponse.json({
      active: true,
      display_name: display.display_name,
      settings: savedSettings?.settings || {},
      advertisements: (ads || []).map(ad => ({
        id: ad.id,
        title: ad.title,
        subtitle: ad.subtitle,
        image_url: ad.public_url,
        duration_seconds: ad.duration_seconds,
        sort_order: ad.sort_order,
      })),
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("Public TV playlist request failed:", error);
    return NextResponse.json({ active: false, advertisements: [], message: "TV playlist is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
