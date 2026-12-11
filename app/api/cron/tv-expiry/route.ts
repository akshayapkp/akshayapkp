import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const BUCKET = "tv-advertisements";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || authorization !== "Bearer " + secret) {
    return NextResponse.json({ success: false, message: "Unauthorized." }, { status: 401 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ success: false, message: "TV cleanup is not configured." }, { status: 503 });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const { error: markError } = await db.rpc("mark_expired_tv_ads");
    if (markError) throw markError;
    const { data: pending, error } = await db.from("tv_advertisements")
      .select("id,original_path,display_path")
      .eq("deletion_status", "pending")
      .lte("delete_after", new Date().toISOString())
      .limit(100);
    if (error) throw error;
    let deleted = 0;
    const failures: string[] = [];
    for (const ad of pending || []) {
      const paths = Array.from(new Set([ad.original_path, ad.display_path].filter(Boolean)));
      const { error: storageError } = paths.length
        ? await db.storage.from(BUCKET).remove(paths)
        : { error: null };
      if (storageError) { failures.push(ad.id); continue; }
      const { error: updateError } = await db.from("tv_advertisements")
        .update({ status: "deleted", deletion_status: "deleted", deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", ad.id);
      if (updateError) failures.push(ad.id); else deleted += 1;
    }
    return NextResponse.json({ success: true, expiredMarked: true, deleted, failedIds: failures });
  } catch (error) {
    console.error("TV expiry cleanup:", error);
    return NextResponse.json({ success: false, message: error instanceof Error ? error.message : "Expiry cleanup failed." }, { status: 500 });
  }
}
