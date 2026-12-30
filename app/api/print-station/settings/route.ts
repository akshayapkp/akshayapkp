import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePrintStationAdmin } from "@/lib/print-station-drive";
import {
  canonicalCustomerUrl,
  normalizeDriveCleanup,
  DEFAULT_DRIVE_CLEANUP,
} from "@/lib/print-station-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const defaults = {
  // "pricing" key kept for saved-data compatibility; it now holds only
  // service names + minimum copies. No prices, no payment (2026-12-30).
  pricing: {
    minimumCopies: 1,
    services: [
      {
        id: "a4",
        name: "A4",
        unit: "page",
        group: "PRINT DOCUMENTS",
      },
      {
        id: "a3",
        name: "A3",
        unit: "page",
        group: "PRINT DOCUMENTS",
      },
      {
        id: "legal",
        name: "Legal",
        unit: "page",
        group: "PRINT DOCUMENTS",
      },
      {
        id: "pvc",
        name: "PVC ID Card",
        unit: "card",
        group: "PHOTOS & ID",
      },
      {
        id: "laminated",
        name: "Laminated ID Card",
        unit: "card",
        group: "PHOTOS & ID",
      },
      {
        id: "mini",
        name: "Mini Print / Collage",
        unit: "sheet",
        group: "PHOTOS & ID",
      },
      {
        id: "idcopy",
        name: "ID Card Copy",
        unit: "sheet",
        group: "PHOTOS & ID",
      },
      {
        id: "passport",
        name: "Passport Photo",
        unit: "set",
        group: "PHOTOS & ID",
      },
      {
        id: "binding",
        name: "Thermal Binding",
        unit: "book",
        group: "BINDING",
      },
    ],
  },
  location: {
    name: "Akshaya Center Pookiparamba",
    address: "",
    latitude: null as number | null,
    longitude: null as number | null,
    radiusMeters: 250,
  },
  qr: { enabled: true, customerUrl: canonicalCustomerUrl() },
  driveCleanup: { ...DEFAULT_DRIVE_CLEANUP },
};

function db() {
  const url =
    process.env.PRINT_STATION_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key)
    throw new Error("Supabase server credentials are not configured.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).schema("public");
}

export async function GET() {
  if (!(await requirePrintStationAdmin()))
    return NextResponse.json(
      { error: "Admin access required." },
      { status: 403 },
    );
  try {
    const { data, error } = await db()
      .from("print_station_settings")
      .select("settings,updated_at")
      .eq("id", "akshaya-pkp")
      .maybeSingle();
    if (error) throw error;
    const saved = data?.settings || {};
    // Strip legacy price/payment fields from old saved settings.
    const savedServices = (Array.isArray(saved.pricing?.services)
      ? saved.pricing.services
      : []
    ).map((x: Record<string, unknown>) => ({
      id: String(x.id || ""),
      name: String(x.name || ""),
      unit: String(x.unit || "page"),
      group: String(x.group || "PRINT DOCUMENTS"),
    }));
    const mergedServices = [
      ...savedServices,
      ...defaults.pricing.services.filter(
        (d) => !savedServices.some((x: { id: string }) => x.id === d.id),
      ),
    ];
    return NextResponse.json({
      settings: {
        pricing: {
          minimumCopies: Math.max(
            1,
            Math.floor(Number(saved.pricing?.minimumCopies) || 1),
          ),
          services: mergedServices,
        },
        location: { ...defaults.location, ...(saved.location || {}) },
        qr: {
          enabled: true,
          customerUrl: canonicalCustomerUrl(saved.qr?.customerUrl),
        },
        driveCleanup: normalizeDriveCleanup(saved.driveCleanup),
      },
      updatedAt: data?.updated_at || null,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Settings load failed." },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  if (!(await requirePrintStationAdmin()))
    return NextResponse.json(
      { error: "Admin access required." },
      { status: 403 },
    );
  try {
    const s = (await request.json())?.settings;
    if (!s || typeof s !== "object")
      return NextResponse.json(
        { error: "Settings required." },
        { status: 400 },
      );
    const services = Array.isArray(s.pricing?.services)
      ? s.pricing.services
          .map((x: Record<string, unknown>) => ({
            id: String(x.id || crypto.randomUUID()).slice(0, 80),
            name: String(x.name || "")
              .trim()
              .slice(0, 100),
            unit: String(x.unit || "page").slice(0, 20),
            group: ["PRINT DOCUMENTS", "PHOTOS & ID", "BINDING"].includes(
              String(x.group),
            )
              ? String(x.group)
              : "PRINT DOCUMENTS",
          }))
          .filter((x: { name: string }) => x.name)
      : defaults.pricing.services;
    const safe = {
      // Legacy payment/price fields in the payload are ignored/stripped.
      pricing: {
        minimumCopies: Math.max(
          1,
          Math.floor(Number(s.pricing?.minimumCopies) || 1),
        ),
        services,
      },
      location: {
        name: String(s.location?.name || defaults.location.name).slice(0, 120),
        address: String(s.location?.address || "").slice(0, 500),
        latitude: Number.isFinite(Number(s.location?.latitude))
          ? Number(s.location.latitude)
          : null,
        longitude: Number.isFinite(Number(s.location?.longitude))
          ? Number(s.location.longitude)
          : null,
        radiusMeters: Math.max(
          50,
          Math.min(5000, Number(s.location?.radiusMeters) || 250),
        ),
      },
      // Canonical production URL only — a poster QR must never point at
      // localhost or a preview deployment.
      qr: {
        enabled: true,
        customerUrl: canonicalCustomerUrl(s.qr?.customerUrl),
      },
      driveCleanup: normalizeDriveCleanup(s.driveCleanup),
    };
    // Preserve the cleanup audit log / last-auto date written by the
    // cleanup runner — a settings save must never wipe them.
    const { data: existing } = await db()
      .from("print_station_settings")
      .select("settings")
      .eq("id", "akshaya-pkp")
      .maybeSingle();
    const prev = existing?.settings || {};
    const toSave = {
      ...safe,
      ...(Array.isArray(prev.driveCleanupLog)
        ? { driveCleanupLog: prev.driveCleanupLog }
        : {}),
      ...(prev.driveCleanupLastAutoDate
        ? { driveCleanupLastAutoDate: prev.driveCleanupLastAutoDate }
        : {}),
    };
    const { error } = await db()
      .from("print_station_settings")
      .upsert(
        {
          id: "akshaya-pkp",
          settings: toSave,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" },
      );
    if (error) throw error;
    return NextResponse.json({ success: true, settings: safe });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Settings save failed." },
      { status: 500 },
    );
  }
}
