import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 256 * 1024;
const isFiniteAmount = (value: unknown) => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 100000000;

export async function POST(request: Request) {
  const session = await getResumeSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > MAX_BODY_BYTES) return NextResponse.json({ error: "Payload too large." }, { status: 413 });

  let payload: any;
  try { payload = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }

  const bill = payload?.bill;
  if (!bill || typeof bill.legacy_id !== "string" || !bill.legacy_id.trim() || bill.legacy_id.length > 200) {
    return NextResponse.json({ error: "A valid bill ID is required." }, { status: 400 });
  }
  if (!Array.isArray(payload.items) || payload.items.length < 1 || payload.items.length > 100 ||
      !Array.isArray(payload.service_entries) || payload.service_entries.length !== payload.items.length ||
      !isFiniteAmount(bill.total_amount) || !isFiniteAmount(bill.received_amount) ||
      !isFiniteAmount(bill.cash_received) || !isFiniteAmount(bill.gpay_amount) ||
      !isFiniteAmount(bill.pending_amount)) {
    return NextResponse.json({ error: "Invalid bill totals or line items." }, { status: 400 });
  }
  for (const item of payload.items) {
    if (!item || typeof item.service_name !== "string" || !item.service_name.trim() ||
        !isFiniteAmount(item.quantity) || item.quantity <= 0 ||
        !isFiniteAmount(item.service_charge) || !isFiniteAmount(item.department_charge) ||
        !isFiniteAmount(item.wallet_charge) || !isFiniteAmount(item.line_total)) {
      return NextResponse.json({ error: "Invalid service item." }, { status: 400 });
    }
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "Server-side database is not configured." }, { status: 503 });

  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.rpc("sync_service_entry_bill", { p_payload: payload });
    if (error) throw error;
    return NextResponse.json({ synced: true, result: data });
  } catch (error) {
    console.error("Relational bill sync failed", error);
    return NextResponse.json({ error: "Relational sync failed; the original bill remains saved. Do not complete it again." }, { status: 503 });
  }
}
