import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    return NextResponse.json(
      { error: "Smart Contacts server connection is not configured." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const pageSize = 1000;
    const contacts: unknown[] = [];
    let offset = 0;

    while (true) {
      const { data, error } = await db
        .from("smart_contacts")
        .select("*")
        .eq("active", true)
        .order("name")
        .range(offset, offset + pageSize - 1);

      if (error) throw error;
      const batch = data || [];
      contacts.push(...batch);
      if (batch.length < pageSize) break;
      offset += pageSize;
    }

    return NextResponse.json(
      { contacts },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    console.error("[smart-contacts] Read failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to load contacts." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
