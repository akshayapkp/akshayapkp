import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { canonicalCustomerUrl } from "@/lib/print-station-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const url =
      process.env.PRINT_STATION_SUPABASE_URL ||
      process.env.SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key =
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) throw new Error("Service configuration unavailable.");
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    }).schema("public");
    const [{ data, error }, { data: drive, error: driveError }] =
      await Promise.all([
        db
          .from("print_station_settings")
          .select("settings")
          .eq("id", "akshaya-pkp")
          .maybeSingle(),
        db
          .from("print_station_drive_connection")
          .select("id,drive_folder_id")
          .eq("id", "akshaya-pkp")
          .maybeSingle(),
      ]);
    if (error) throw error;
    if (driveError) throw driveError;
    const s = data?.settings || {};
    return NextResponse.json(
      {
        settings: {
          // Service names only — no prices or payment settings are ever
          // sent to customers (payment is collected at the counter).
          services: (Array.isArray(s.pricing?.services)
            ? s.pricing.services
            : []
          ).map((x: Record<string, unknown>) => ({
            id: String(x.id || ""),
            name: String(x.name || ""),
            unit: String(x.unit || "page"),
            group: String(x.group || "PRINT DOCUMENTS"),
          })),
          minimumCopies: Math.max(
            1,
            Math.floor(Number(s.pricing?.minimumCopies) || 1),
          ),
          // Centre name/address only — no location verification anymore,
          // so coordinates are never sent to customers.
          location: {
            name: s.location?.name || "",
            address: s.location?.address || "",
          },
          qr: { customerUrl: canonicalCustomerUrl(s.qr?.customerUrl) },
        },
        storageConnected: !!drive,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return NextResponse.json(
      {
        error: e instanceof Error ? e.message : "Could not load print options.",
      },
      { status: 500 },
    );
  }
}
