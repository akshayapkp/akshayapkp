import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_KEYS = new Set([
  "managedServices", "managedWallets", "walletTransactions", "managedCustomers",
  "savedBillsList", "serviceEntries", "smart_akshaya_bills", "performanceRecords",
  "billedServicesData", "deletedBillIds", "deletedWalletIds", "deletedExpenseIds", "expensesData", "staff_attendance_logs",
]);

function database() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Server-side migration is not configured.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function identity(item: any, key: string) {
  const id = item?.id ?? item?.billId ?? item?.billID ?? item?.invoiceId ?? item?.staffId;
  if (id !== undefined && id !== null && String(id).trim()) return String(id).slice(0, 200);
  if (key === "managedCustomers") {
    const mobile = String(item?.mobile ?? "").trim();
    const name = String(item?.name ?? "").trim().toLowerCase();
    if (mobile || name) return "customer-" + createHash("sha256").update(mobile + "|" + name).digest("hex").slice(0, 48);
  }
  if (key === "managedServices") {
    const name = String(item?.name ?? item?.title ?? "").trim().toLowerCase();
    if (name) return "service-" + createHash("sha256").update(name).digest("hex").slice(0, 48);
  }
  return "legacy-" + createHash("sha256").update(JSON.stringify(item)).digest("hex").slice(0, 48);
}

export async function GET() {
  const session = await getResumeSession();
  if (!session || session.role.toLowerCase() !== "admin") return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  try {
    const db = database();
    const counts: Record<string, number> = {};
    let existingRecords = 0;
    for (const key of ALLOWED_KEYS) {
      const { count, error } = await db.from("akshaya_shared_records")
        .select("record_id", { count: "exact", head: true })
        .eq("storage_key", key);
      if (error) throw error;
      counts[key] = count ?? 0;
      existingRecords += count ?? 0;
    }
    return NextResponse.json({ success: true, counts, existingRecords }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Migration status failed:", error);
    return NextResponse.json({ error: "Could not read migration status." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getResumeSession();
  if (!session || session.role.toLowerCase() !== "admin") return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  const key = String(body?.key ?? "");
  const records = body?.records;
  if (!ALLOWED_KEYS.has(key) || !Array.isArray(records) || records.length > 200) {
    return NextResponse.json({ error: "Invalid key or batch size. Send at most 200 records per request." }, { status: 400 });
  }
  if (JSON.stringify(records).length > 1_000_000) return NextResponse.json({ error: "Batch is too large. Send smaller batches." }, { status: 413 });

  const rows = records.filter((item: any) => item !== null && item !== undefined && typeof item !== "function").map((item: any) => ({
    storage_key: key,
    record_id: identity(item, key),
    payload: item,
    updated_by: session.username,
  }));
  if (!rows.length) return NextResponse.json({ success: true, inserted: 0, received: records.length });

  try {
    const { data, error } = await database().from("akshaya_shared_records")
      .upsert(rows, { onConflict: "storage_key,record_id", ignoreDuplicates: true })
      .select("record_id");
    if (error) throw error;
    return NextResponse.json({ success: true, inserted: data?.length ?? 0, received: records.length, skippedExisting: rows.length - (data?.length ?? 0) });
  } catch (error) {
    console.error("Legacy browser data migration failed:", error);
    return NextResponse.json({ error: "Migration batch failed. Original browser data was not changed." }, { status: 500 });
  }
}
