import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePrintStationStaff } from "@/lib/print-station-drive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

/* Live Jobs: admin, or staff with the "Print Station" permission. */
export async function GET() {
  if (!(await requirePrintStationStaff()))
    return NextResponse.json(
      { error: "Print Station access required." },
      { status: 403 },
    );
  try {
    const { data, error } = await db()
      .from("print_station_jobs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    // No amount/payment surfaces anymore — strip legacy columns so old
    // rows never show a charge or payment state to staff.
    const jobs = (data || []).map((j: Record<string, unknown>) => {
      const { amount, payment_method, payment_status, ...rest } = j;
      void amount;
      void payment_method;
      void payment_status;
      return rest;
    });
    return NextResponse.json({ jobs });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Could not load print jobs." },
      { status: 500 },
    );
  }
}

/* Update one job's status. No payment state anymore (counter collects). */
export async function PATCH(request: Request) {
  if (!(await requirePrintStationStaff()))
    return NextResponse.json(
      { error: "Print Station access required." },
      { status: 403 },
    );
  try {
    const body = await request.json().catch(() => ({}));
    const id = body?.id;
    if (id === undefined || id === null || String(id).length > 80)
      return NextResponse.json({ error: "Job id required." }, { status: 400 });
    const update: Record<string, string> = {};
    if (body.status !== undefined) {
      if (!["pending", "done"].includes(body.status))
        return NextResponse.json({ error: "Invalid status." }, { status: 400 });
      update.status = body.status;
    }
    if (!Object.keys(update).length)
      return NextResponse.json(
        { error: "Nothing to update." },
        { status: 400 },
      );
    const { data, error } = await db()
      .from("print_station_jobs")
      .update(update)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!data)
      return NextResponse.json({ error: "Job not found." }, { status: 404 });
    return NextResponse.json({ success: true, job: data });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Could not update job." },
      { status: 500 },
    );
  }
}
