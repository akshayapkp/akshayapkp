import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHash, randomBytes } from "node:crypto";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const BUCKET = "tv-advertisements";
const MAX_BYTES = 12 * 1024 * 1024;

function database() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("TV Advertisement server is not configured. Add SUPABASE_SERVICE_ROLE_KEY in Vercel.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function hashToken(token: string) { return createHash("sha256").update(token).digest("hex"); }
function expiryFor(type: string, days: string, date: string): string | null {
  if (type === "unlimited") return null;
  if (type === "days") {
    const count = Number(days);
    if (!Number.isInteger(count) || count < 1 || count > 3650) throw new Error("Validity days must be between 1 and 3650.");
    return new Date(Date.now() + count * 86400000).toISOString();
  }
  if (type === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Please choose a valid expiry date.");
    // The selected date remains valid through 11:59:59 PM in India (UTC+05:30).
    return new Date(Date.parse(date + "T18:29:59.999Z")).toISOString();
  }
  throw new Error("Invalid validity option.");
}
async function authorizeTVAccess() {
  const session = await getResumeSession();
  if (!session) return { session: null, db: null, isAdmin: false, canUpload: false, response: NextResponse.json({ success: false, message: "Please sign in again." }, { status: 401 }) };
  const db = database();
  const role = String(session.role || "").trim().toLowerCase();
  const isAdmin = role === "admin";
  if (isAdmin) return { session, db, isAdmin: true, canUpload: true, response: null };

  const { data, error } = await db.from("feature_permissions").select("permissions").eq("id", 1).maybeSingle();
  if (error) {
    console.error("[tv-admin] permission lookup failed:", error);
    return { session, db, isAdmin: false, canUpload: false, response: NextResponse.json({ success: false, message: "TV upload permission could not be verified." }, { status: 503 }) };
  }
  const item = Array.isArray(data?.permissions)
    ? data.permissions.find((entry: any) => String(entry?.featureName || "").trim().toLowerCase() === "tv advertisement management")
    : null;
  const canUpload = role === "accountant"
    ? Boolean(item?.accountantAccess)
    : ["online_staff", "online staff", "onlinestaff"].includes(role)
      ? Boolean(item?.onlineStaffAccess)
      : Boolean(item?.staffAccess);
  if (!canUpload) return { session, db, isAdmin: false, canUpload: false, response: NextResponse.json({ success: false, message: "TV Advertisement Upload permission ഇല്ല. Admin-നോട് permission enable ചെയ്യാൻ ആവശ്യപ്പെടുക." }, { status: 403 }) };
  return { session, db, isAdmin: false, canUpload: true, response: null };
}

export async function GET(request: Request) {
  const auth = await authorizeTVAccess();
  if (auth.response) return auth.response;
  try {
    const db = auth.db!;
    if (!auth.isAdmin) {
      const [{ data: displays, error: displayError }, { data: advertisements, error: adError }] = await Promise.all([
        db.from("tv_displays").select("id,display_name,is_active").eq("is_active", true).order("created_at", { ascending: false }),
        db.from("tv_advertisements").select("id,display_id,title,public_url,duration_seconds,status,validity_type,expires_at,expiry_action,created_at,sort_order").eq("status", "active").order("sort_order").order("created_at", { ascending: false }),
      ]);
      if (displayError) throw displayError;
      if (adError) throw adError;
      return NextResponse.json({ displays: displays || [], advertisements: advertisements || [], displaySettings: [] }, { headers: { "Cache-Control": "no-store" } });
    }
    const [{ data: displays, error: displayError }, { data: advertisements, error: adError }, { data: displaySettings, error: settingsError }] = await Promise.all([
      db.from("tv_displays").select("id,display_name,is_active,last_seen_at,created_at").order("created_at", { ascending: false }),
      db.from("tv_advertisements").select("id,display_id,title,public_url,duration_seconds,status,validity_type,expires_at,expiry_action,created_at,sort_order").order("sort_order").order("created_at", { ascending: false }),
      db.from("tv_display_settings").select("display_id,settings"),
    ]);
    if (displayError) throw displayError;
    if (adError) throw adError;
    if (settingsError) throw settingsError;
    return NextResponse.json({ displays: displays || [], advertisements: advertisements || [], displaySettings: displaySettings || [] }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("TV admin GET:", error);
    return NextResponse.json({ success: false, message: error instanceof Error ? error.message : "Could not load TV settings." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await authorizeTVAccess();
  if (auth.response) return auth.response;
  try {
    const db = auth.db!;
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const body = await request.json();
      if (!auth.isAdmin) return NextResponse.json({ success: false, message: "Admin access required for TV settings changes." }, { status: 403 });
      if (body.action === "create-display") {
        const displayName = String(body.displayName || "Akshaya Pookiparamb TV").trim().slice(0, 100);
        if (!displayName) return NextResponse.json({ success: false, message: "TV name is required." }, { status: 400 });
        const token = randomBytes(32).toString("base64url");
        const { data: display, error } = await db.from("tv_displays").insert({ display_name: displayName, token_hash: hashToken(token) }).select("id,display_name,is_active,last_seen_at").single();
        if (error) throw error;
        const { error: settingsError } = await db.from("tv_display_settings").insert({ display_id: display.id });
        if (settingsError) throw settingsError;
        const origin = new URL(request.url).origin;
        return NextResponse.json({ success: true, display, url: origin + "/tv" });
      }
      if (body.action === "rotate-token") {
        const id = String(body.displayId || "");
        const token = randomBytes(32).toString("base64url");
        const { error } = await db.from("tv_displays").update({ token_hash: hashToken(token), updated_at: new Date().toISOString() }).eq("id", id);
        if (error) throw error;
        return NextResponse.json({ success: true, token, url: new URL(request.url).origin + "/tv/" + token });
      }
      if (body.action === "update-settings") {
        const displayId = String(body.displayId || "");
        const incoming = body.settings && typeof body.settings === "object" ? body.settings : {};
        const settings = {
          transition: ["fade","slide-left","slide-right","slide-up","slide-down","zoom","zoom-out","flip","rotate","blur","soft-zoom","none"].includes(incoming.transition) ? incoming.transition : "fade",
          default_duration_seconds: Math.max(3, Math.min(600, Number(incoming.default_duration_seconds) || 10)),
          refresh_seconds: Math.max(15, Math.min(300, Number(incoming.refresh_seconds) || 45)),
          fit_mode: "blur-contain",
          grace_period_days: Math.max(0, Math.min(30, Number(incoming.grace_period_days ?? 3))),
          notices_enabled: incoming.notices_enabled !== false,
          ticker_text: String(incoming.ticker_text || "").slice(0, 300),
          show_date_slide: incoming.show_date_slide !== false,
          show_services_slide: incoming.show_services_slide !== false,
          show_centre_slide: incoming.show_centre_slide !== false,
          transition_variety: Boolean(incoming.transition_variety),
          notice_duration_seconds: Math.max(5, Math.min(60, Number(incoming.notice_duration_seconds) || 12)),
          new_badge_hours: Math.max(1, Math.min(336, Number(incoming.new_badge_hours) || 48)),
          contact_mobile: String(incoming.contact_mobile || "9447906582").replace(/[^0-9+ ]/g, "").slice(0, 20),
          contact_whatsapp: String(incoming.contact_whatsapp || "9037296582").replace(/[^0-9+ ]/g, "").slice(0, 20),
        };
        const { error } = await db.from("tv_display_settings").upsert({ display_id: displayId, settings, updated_at: new Date().toISOString() }, { onConflict: "display_id" });
        if (error) throw error;
        return NextResponse.json({ success: true, settings });
      }
      if (body.action === "set-display-active") {
        const { error } = await db.from("tv_displays").update({ is_active: Boolean(body.isActive), updated_at: new Date().toISOString() }).eq("id", String(body.displayId || ""));
        if (error) throw error;
        return NextResponse.json({ success: true });
      }
      if (body.action === "restore-ad") {
        const id = String(body.id || "");
        const { error } = await db.from("tv_advertisements").update({
          status: "active", validity_type: "unlimited", expires_at: null,
          deletion_status: "restored", delete_after: null, deleted_at: null,
          updated_at: new Date().toISOString(),
        }).eq("id", id).eq("deletion_status", "pending");
        if (error) throw error;
        return NextResponse.json({ success: true });
      }
      if (body.action === "update-ad") {
        const id = String(body.id || "");
        const patch: Record<string, unknown> = {};
        if (body.status && ["active","paused","hidden","archived"].includes(body.status)) patch.status = body.status;
        if (body.durationSeconds !== undefined) {
          const seconds = Number(body.durationSeconds);
          if (!Number.isInteger(seconds) || seconds < 3 || seconds > 600) throw new Error("Slide duration must be 3–600 seconds.");
          patch.duration_seconds = seconds;
        }
        if (body.sortOrder !== undefined) patch.sort_order = Math.max(0, Math.min(10000, Number(body.sortOrder) || 0));
        if (body.pinned !== undefined) patch.pinned = Boolean(body.pinned);
        if (body.showOn && ["tv","homepage","both"].includes(body.showOn)) patch.show_on = body.showOn;
        if (body.startsAt !== undefined) patch.starts_at = body.startsAt ? new Date(String(body.startsAt)).toISOString() : null;
        if (body.title !== undefined) patch.title = String(body.title).trim().slice(0, 180);
        if (body.subtitle !== undefined) patch.subtitle = String(body.subtitle).slice(0, 2000);
        patch.updated_at = new Date().toISOString();
        const { error } = await db.from("tv_advertisements").update(patch).eq("id", id);
        if (error && /starts_at|show_on|pinned/.test(error.message || "")) {
          return NextResponse.json({ success: false, message: "Run supabase/migrations/202612290003_tv_schedule.sql once in Supabase, then retry." }, { status: 503 });
        }
        if (error) throw error;
        return NextResponse.json({ success: true });
      }
      return NextResponse.json({ success: false, message: "Unsupported TV action." }, { status: 400 });
    }

    if (!auth.canUpload) return NextResponse.json({ success: false, message: "TV upload permission required." }, { status: 403 });
    const form = await request.formData();
    if (form.get("action") !== "upload-ad") return NextResponse.json({ success: false, message: "Unsupported upload action." }, { status: 400 });
    const displayId = String(form.get("displayId") || "");
    const title = String(form.get("title") || "").trim().slice(0, 180) || (form.get("file") instanceof File ? (form.get("file") as File).name.replace(/\.[^.]+$/, "").slice(0, 180) : "Poster");
    const file = form.get("file");
    if (!displayId || !(file instanceof File)) return NextResponse.json({ success: false, message: "TV display and image are required." }, { status: 400 });
    if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > MAX_BYTES || file.size < 1) {
      return NextResponse.json({ success: false, message: "Use JPG, PNG or WebP images up to 12 MB." }, { status: 400 });
    }
    const durationSeconds = Number(form.get("durationSeconds") || 10);
    if (!Number.isInteger(durationSeconds) || durationSeconds < 3 || durationSeconds > 600) throw new Error("Slide duration must be 3–600 seconds.");
    const validityType = String(form.get("validityType") || "unlimited");
    const expiresAt = expiryFor(validityType, String(form.get("days") || ""), String(form.get("expiryDate") || ""));
    const expiryAction = String(form.get("expiryAction") || "delete");
    if (!["delete","hide","archive"].includes(expiryAction)) throw new Error("Invalid expiry action.");
    const { data: display, error: displayError } = await db.from("tv_displays").select("id").eq("id", displayId).maybeSingle();
    if (displayError || !display) throw new Error("Selected TV display was not found.");
    const id = randomBytes(16).toString("hex");
    const path = "originals/" + displayId + "/" + id + "." + (file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg");
    const bytes = Buffer.from(await file.arrayBuffer());
    const { error: uploadError } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: file.type, cacheControl: "31536000", upsert: false });
    if (uploadError) throw uploadError;
    const { data: publicData } = db.storage.from(BUCKET).getPublicUrl(path);
    const { data: savedSettings } = await db.from("tv_display_settings").select("settings").eq("display_id", displayId).maybeSingle();
    const gracePeriodDays = Math.max(0, Math.min(30, Number(savedSettings?.settings?.grace_period_days ?? 3)));
    const baseRow: Record<string, unknown> = {
      display_id: displayId, title, subtitle: String(form.get("subtitle") || "").slice(0, 2000), original_path: path, display_path: path,
      public_url: publicData.publicUrl, duration_seconds: durationSeconds,
      validity_type: validityType, expires_at: expiresAt, expiry_action: expiryAction,
      grace_period_days: gracePeriodDays, status: "active",
    };
    const showOn = String(form.get("showOn") || "tv");
    const startsAtRaw = String(form.get("startsAt") || "");
    let { error: insertError } = await db.from("tv_advertisements").insert({
      ...baseRow,
      show_on: ["tv","homepage","both"].includes(showOn) ? showOn : "tv",
      starts_at: startsAtRaw ? new Date(startsAtRaw).toISOString() : null,
      pinned: form.get("pinned") === "1",
    });
    if (insertError && /starts_at|show_on|pinned/.test(insertError.message || "")) {
      ({ error: insertError } = await db.from("tv_advertisements").insert(baseRow));
    }
    if (insertError) {
      await db.storage.from(BUCKET).remove([path]);
      throw insertError;
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("TV admin POST:", error);
    return NextResponse.json({ success: false, message: error instanceof Error ? error.message : "TV action failed." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await authorizeTVAccess();
  if (auth.response) return auth.response;
  if (!auth.isAdmin) return NextResponse.json({ success: false, message: "Admin access required for poster deletion." }, { status: 403 });
  try {
    const body = await request.json();
    const db = auth.db!;
    const { data: ad, error } = await db.from("tv_advertisements").select("id,original_path,display_path").eq("id", String(body.id || "")).maybeSingle();
    if (error) throw error;
    if (!ad) return NextResponse.json({ success: false, message: "Poster not found." }, { status: 404 });
    const paths = Array.from(new Set([ad.original_path, ad.display_path].filter(Boolean)));
    if (paths.length) {
      const { error: storageError } = await db.storage.from(BUCKET).remove(paths);
      if (storageError) throw storageError;
    }
    const { error: deleteError } = await db.from("tv_advertisements").delete().eq("id", ad.id);
    if (deleteError) throw deleteError;
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("TV admin DELETE:", error);
    return NextResponse.json({ success: false, message: error instanceof Error ? error.message : "Poster delete failed." }, { status: 500 });
  }
}
