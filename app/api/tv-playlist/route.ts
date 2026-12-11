import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") || "";
  if (token.length < 32 || token.length > 200) {
    return NextResponse.json({ active: false, advertisements: [] }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return NextResponse.json({ active: false, message: "TV display service is not configured." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.schema("private").rpc("get_tv_playlist", { p_token: token });
    if (error) throw error;
    const result = data && typeof data === "object" ? data : { active: false, advertisements: [] };
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("TV playlist request failed:", error);
    return NextResponse.json({ active: false, advertisements: [], message: "TV playlist is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
