import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_KEYS = new Set([
  "managedServices",
  "managedWallets",
  "walletTransactions",
  "managedCustomers",
  "savedBillsList",
  "serviceEntries",
  "smart_akshaya_bills",
  "performanceRecords",
  "billedServicesData",
  "deletedBillIds",
  "expensesData",
  "staff_attendance_logs",
  "customerApplications",
  "role_feature_permissions",
]);

function dbClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Server-side Supabase storage is not configured.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET() {
  const session = await getResumeSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  try {
    const db = dbClient();
    const { data, error } = await db
      .from("akshaya_shared_records")
      .select("storage_key, record_id, payload, updated_at")
      .eq("record_id", "__snapshot__")
      .order("updated_at", { ascending: true });
    if (error) throw error;

    const records: Record<string, unknown[]> = {};
    for (const key of ALLOWED_KEYS) records[key] = [];
    for (const row of data ?? []) {
      if (ALLOWED_KEYS.has(row.storage_key) && Array.isArray(row.payload)) {
        records[row.storage_key] = row.payload;
      }
    }
    return NextResponse.json({ records }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Shared storage read failed", error);
    return NextResponse.json({ error: "Shared storage is temporarily unavailable." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const session = await getResumeSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const input = body?.records;
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return NextResponse.json({ error: "records must be an object of arrays." }, { status: 400 });
  }

  const rows: Array<{ storage_key: string; record_id: string; payload: unknown[]; updated_at: string; updated_by: string }> = [];
  let totalBytes = 0;
  const now = new Date().toISOString();

  try {
    const db = dbClient();
    for (const [key, incoming] of Object.entries(input)) {
      if (!ALLOWED_KEYS.has(key) || !Array.isArray(incoming) || incoming.length > 50000) {
        return NextResponse.json({ error: `Invalid shared storage key or array: ${key}` }, { status: 400 });
      }

      let value = incoming as unknown[];
      if (body?.mode === "merge") {
        const { data: existingRow, error: readError } = await db
          .from("akshaya_shared_records")
          .select("payload")
          .eq("storage_key", key)
          .eq("record_id", "__snapshot__")
          .maybeSingle();
        if (readError) throw readError;

        const existing = Array.isArray(existingRow?.payload) ? existingRow.payload as unknown[] : [];
        const merged = new Map<string, unknown>();
        const identity = (item: unknown) => {
          if (item === null || typeof item !== "object") return "value:" + JSON.stringify(item);
          const record = item as Record<string, unknown>;
          const stable = record.id ?? record.billId ?? record.billID ?? record.invoiceId ?? record.staffId ?? record.applicationNumber;
          if (stable !== undefined && stable !== null && String(stable).trim()) return "id:" + String(stable);
          return "value:" + JSON.stringify(item);
        };
        for (const item of existing) merged.set(identity(item), item);
        for (const item of incoming) {
          const keyForItem = identity(item);
          if (!merged.has(keyForItem)) merged.set(keyForItem, item);
        }
        value = Array.from(merged.values());
      }

      const serialized = JSON.stringify(value);
      totalBytes += Buffer.byteLength(serialized, "utf8");
      if (totalBytes > 4 * 1024 * 1024) {
        return NextResponse.json({ error: "Shared storage update exceeds the 4 MB safety limit." }, { status: 413 });
      }
      rows.push({
        storage_key: key,
        record_id: "__snapshot__",
        payload: value,
        updated_at: now,
        updated_by: session.username,
      });
    }

    if (rows.length === 0) return NextResponse.json({ saved: 0 });
    const { error } = await db
      .from("akshaya_shared_records")
      .upsert(rows, { onConflict: "storage_key,record_id" });
    if (error) throw error;
    return NextResponse.json({ saved: rows.length, updatedAt: now }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Shared storage write failed", error);
    return NextResponse.json({ error: "Shared storage is temporarily unavailable." }, { status: 503 });
  }
}
