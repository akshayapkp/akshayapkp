import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { readNotices } from "@/lib/notices-store";
import { validateNotices } from "@/lib/notices-validate";
import { notices as staticNotices } from "@/data/notices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public read-only TV playlist. Admin mutations remain protected by /api/tv-admin.
export async function GET(request: Request) {
  /* One poster library (TV Management -> tv_advertisements) feeds both
     surfaces, so the homepage shows the same posters added there.
     Homepage (?for=homepage) gets every active library poster —
     previously it reused the TV filter (show_on tv/both), so a
     "Homepage മാത്രം" poster never reached the homepage. The TV
     display keeps show_on tv/both, so homepage-only posters stay
     off the TV. Existing posters (default show_on=tv) keep showing
     on the homepage exactly as before. */
  const forHomepage = new URL(request.url).searchParams.get("for") === "homepage";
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
    const { data: savedSettings, error: settingsError } = await db.from("tv_display_settings").select("settings").eq("display_id", display.id).maybeSingle();
    if (settingsError) throw settingsError;
    // Newer columns (starts_at/show_on/pinned) may not exist before the
    // 202612290003 migration — fall back to the original column set.
    let ads: any[] | null = null;
    let richQuery = db.from("tv_advertisements")
      .select("id,title,subtitle,public_url,duration_seconds,sort_order,starts_at,show_on,pinned")
      .eq("display_id", display.id).eq("status", "active")
      .or("expires_at.is.null,expires_at.gt." + now)
      .or("starts_at.is.null,starts_at.lte." + now);
    if (!forHomepage) richQuery = richQuery.in("show_on", ["tv", "both"]);
    const rich = await richQuery
      .order("pinned", { ascending: false })
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (!rich.error) ads = rich.data;
    else {
      const basic = await db.from("tv_advertisements")
        .select("id,title,subtitle,public_url,duration_seconds,sort_order")
        .eq("display_id", display.id).eq("status", "active")
        .or("expires_at.is.null,expires_at.gt." + now)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });
      if (basic.error) throw basic.error;
      ads = basic.data;
    }
    // Instinct notices (existing notices-only feed) auto-join the TV playlist.
    // Links are staff/reference only — never sent to the TV.
    let tvNotices: any[] = [];
    let noticesUpdatedAt: string | undefined;
    try {
      const record = await readNotices();
      const source = record?.notices?.length ? record.notices : staticNotices;
      noticesUpdatedAt = record?.updated_at;
      const validated = validateNotices({ notices: source });
      const todayIST = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
      if ("notices" in validated) {
        tvNotices = validated.notices
          .filter(n => !n.lastDate || n.lastDate >= todayIST)
          .map(({ link: _link, ...rest }) => rest);
      }
    } catch { /* notices unavailable: posters still play */ }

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
        pinned: Boolean(ad.pinned),
      })),
      notices: tvNotices,
      notices_updated_at: noticesUpdatedAt,
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("Public TV playlist request failed:", error);
    return NextResponse.json({ active: false, advertisements: [], message: "TV playlist is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
