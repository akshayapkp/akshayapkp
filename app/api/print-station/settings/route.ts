import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePrintStationAdmin } from "@/lib/print-station-drive";
import {
  canonicalCustomerUrl,
  normalizeDriveCleanup,
  normalizePaymentSettings,
  DEFAULT_DRIVE_CLEANUP,
  DEFAULT_PAYMENT_SETTINGS,
} from "@/lib/print-station-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const defaults = {
  pricing: {
    blackWhite: 5,
    colour: 15,
    a4: 5,
    a3: 15,
    // Null = not set by admin yet; A4 then uses the A4 service price for
    // both B&W and Colour (no invented colour premium).
    a4BlackWhite: null as number | null,
    a4Colour: null as number | null,
    minimumCopies: 1,
    services: [
      {
        id: "a4",
        name: "A4",
        price: 0.8,
        unit: "page",
        group: "PRINT DOCUMENTS",
      },
      {
        id: "a3",
        name: "A3",
        price: 3,
        unit: "page",
        group: "PRINT DOCUMENTS",
      },
      {
        id: "legal",
        name: "Legal",
        price: 2,
        unit: "page",
        group: "PRINT DOCUMENTS",
      },
      {
        id: "pvc",
        name: "PVC ID Card",
        price: 50,
        unit: "card",
        group: "PHOTOS & ID",
      },
      {
        id: "laminated",
        name: "Laminated ID Card",
        price: 30,
        unit: "card",
        group: "PHOTOS & ID",
      },
      {
        id: "mini",
        name: "Mini Print / Collage",
        price: 15,
        unit: "sheet",
        group: "PHOTOS & ID",
      },
      {
        id: "idcopy",
        name: "ID Card Copy",
        price: 5,
        unit: "sheet",
        group: "PHOTOS & ID",
      },
      {
        id: "passport",
        name: "Passport Photo",
        price: 50,
        unit: "set",
        group: "PHOTOS & ID",
      },
      {
        id: "binding",
        name: "Thermal Binding",
        price: 60,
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
  payment: { ...DEFAULT_PAYMENT_SETTINGS },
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

const rateOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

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
    const savedServices = Array.isArray(saved.pricing?.services)
      ? saved.pricing.services
      : [];
    const mergedServices = [
      ...savedServices,
      ...defaults.pricing.services.filter(
        (d) => !savedServices.some((x: { id: string }) => x.id === d.id),
      ),
    ];
    return NextResponse.json({
      settings: {
        ...defaults,
        ...saved,
        pricing: {
          ...defaults.pricing,
          ...(saved.pricing || {}),
          a4BlackWhite: rateOrNull(saved.pricing?.a4BlackWhite),
          a4Colour: rateOrNull(saved.pricing?.a4Colour),
          services: mergedServices,
        },
        location: { ...defaults.location, ...(saved.location || {}) },
        qr: {
          enabled: true,
          customerUrl: canonicalCustomerUrl(saved.qr?.customerUrl),
        },
        payment: normalizePaymentSettings(saved.payment),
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
            price: Number(x.price),
            unit: String(x.unit || "page").slice(0, 20),
            group: ["PRINT DOCUMENTS", "PHOTOS & ID", "BINDING"].includes(
              String(x.group),
            )
              ? String(x.group)
              : "PRINT DOCUMENTS",
          }))
          .filter(
            (x: { name: string; price: number }) =>
              x.name && Number.isFinite(x.price) && x.price >= 0,
          )
      : defaults.pricing.services;
    const safe = {
      pricing: {
        blackWhite: Math.max(0, Number(s.pricing?.blackWhite ?? 5) || 0),
        colour: Math.max(0, Number(s.pricing?.colour ?? 15) || 0),
        a4: Number(s.pricing?.a4 ?? 5),
        a3: Number(s.pricing?.a3 ?? 15),
        a4BlackWhite: rateOrNull(s.pricing?.a4BlackWhite),
        a4Colour: rateOrNull(s.pricing?.a4Colour),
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
      payment: normalizePaymentSettings(s.payment),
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
