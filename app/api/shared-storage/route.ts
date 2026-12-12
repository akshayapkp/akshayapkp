import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADMIN_ONLY_KEYS = new Set(["role_feature_permissions"]);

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
  "deletedWalletIds",
  "deletedExpenseIds",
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
    const records: Record<string, unknown[]> = {};
    const identities: Record<string, Set<string>> = {};
    for (const key of ALLOWED_KEYS) {
      if (key === "role_feature_permissions" && session.role.toLowerCase() !== "admin") continue;
      records[key] = [];
      identities[key] = new Set<string>();
    }
    const identity = (item: unknown) => {
      if (item === null || typeof item !== "object") return "value:" + JSON.stringify(item);
      const record = item as Record<string, unknown>;
      const stable = record.id ?? record.billId ?? record.billID ?? record.invoiceId ?? record.staffId ?? record.applicationNumber;
      if (stable !== undefined && stable !== null && String(stable).trim()) return "id:" + String(stable);
      return "value:" + JSON.stringify(item);
    };

    for (let from = 0; ; from += 500) {
      const { data, error } = await db
        .from("akshaya_shared_records")
        .select("storage_key, record_id, payload, updated_at")
        .order("storage_key", { ascending: true })
        .order("record_id", { ascending: true })
        .range(from, from + 499);
      if (error) throw error;
      for (const row of data ?? []) {
        if (!ALLOWED_KEYS.has(row.storage_key)) continue;
        if (row.storage_key === "role_feature_permissions" && session.role.toLowerCase() !== "admin") continue;
        const items = row.record_id === "__snapshot__" && Array.isArray(row.payload)
          ? row.payload as unknown[]
          : [row.payload];
        for (const item of items) {
          const key = row.storage_key;
          const itemIdentity = identity(item);
          if (!identities[key]) continue;
          if (!identities[key].has(itemIdentity)) {
            identities[key].add(itemIdentity);
            records[key].push(item);
          }
        }
      }
      if (!data || data.length < 500) break;
    }

    // Keep soft-deleted bills hidden even when an older migrated row still
    // exists in the append-only legacy records.
    const deletedBillIds = new Set((records.deletedBillIds || []).map((value) => String(value)));
    if (deletedBillIds.size) {
      for (const key of ["savedBillsList", "serviceEntries", "smart_akshaya_bills", "performanceRecords", "billedServicesData"]) {
        records[key] = records[key].filter((item: any) => {
          const id = String(item?.billId || item?.billID || item?.invoiceId || item?.id || "");
          return !deletedBillIds.has(id);
        });
      }
    }

    const deletedWalletIds = new Set((records.deletedWalletIds || []).map((value) => String(value)));
    if (deletedWalletIds.size) {
      records.managedWallets = records.managedWallets.filter((item: any) => !deletedWalletIds.has(String(item?.id ?? "")));
    }

    const deletedExpenseIds = new Set((records.deletedExpenseIds || []).map((value) => String(value)));
    if (deletedExpenseIds.size) {
      records.expensesData = records.expensesData.filter((item: any) => !deletedExpenseIds.has(String(item?.id ?? "")));
      records.walletTransactions = records.walletTransactions.filter((item: any) => !deletedExpenseIds.has(String(item?.expenseId ?? "")));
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
  const requestedKeys = Object.keys(input);
  if (requestedKeys.some((key) => ADMIN_ONLY_KEYS.has(key)) && session.role.toLowerCase() !== "admin") {
    return NextResponse.json({ error: "Admin access required for one or more requested data groups." }, { status: 403 });
  }

  const rows: Array<{ storage_key: string; record_id: string; payload: unknown[]; updated_at: string; updated_by: string }> = [];
  let totalBytes = 0;
  const now = new Date().toISOString();

  try {
    const db = dbClient();
    for (const [key, incoming] of Object.entries(input)) {
      // Staff can submit a shared snapshot that includes the service catalogue,
      // but only Admin may change that catalogue through the server API.
      if (key === "managedServices" && session.role.toLowerCase() !== "admin") continue;
      if (!ALLOWED_KEYS.has(key) || !Array.isArray(incoming) || incoming.length > 50000) {
        return NextResponse.json({ error: `Invalid shared storage key or array: ${key}` }, { status: 400 });
      }

      const serialized = JSON.stringify(incoming);
      totalBytes += Buffer.byteLength(serialized, "utf8");
      if (totalBytes > 4 * 1024 * 1024) {
        return NextResponse.json({ error: "Shared storage update exceeds the 4 MB safety limit." }, { status: 413 });
      }

      if (body?.mode === "merge") {
        const { data: snapshot, error: readError } = await db
          .from("akshaya_shared_records")
          .select("payload")
          .eq("storage_key", key)
          .eq("record_id", "__snapshot__")
          .maybeSingle();
        if (readError) throw readError;
        const existing = Array.isArray(snapshot?.payload) ? snapshot.payload as unknown[] : [];
        const identity = (item: unknown) => {
          if (item === null || typeof item !== "object") return "value:" + JSON.stringify(item);
          const record = item as Record<string, unknown>;
          const stable = record.id ?? record.billId ?? record.billID ?? record.invoiceId ?? record.staffId ?? record.applicationNumber;
          if (stable !== undefined && stable !== null && String(stable).trim()) return "id:" + String(stable);
          return "value:" + JSON.stringify(item);
        };
        const existingIds = new Set(existing.map(identity));
        for (const item of incoming) {
          const stableIdentity = identity(item);
          if (existingIds.has(stableIdentity)) continue;
          existingIds.add(stableIdentity);
          const recordId = "record:" + createHash("sha256").update(stableIdentity).digest("hex");
          rows.push({
            storage_key: key,
            record_id: recordId,
            payload: item as unknown[],
            updated_at: now,
            updated_by: session.username,
          });
        }
      } else {
        rows.push({
          storage_key: key,
          record_id: "__snapshot__",
          payload: incoming,
          updated_at: now,
          updated_by: session.username,
        });
      }
    }

    if (rows.length === 0) return NextResponse.json({ saved: 0 });
    const { error } = await db
      .from("akshaya_shared_records")
      .upsert(rows, { onConflict: "storage_key,record_id" });
    if (error) throw error;
    return NextResponse.json({ saved: rows.length, updatedAt: now, mode: body?.mode === "merge" ? "merge" : "snapshot" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Shared storage write failed", error);
    return NextResponse.json({ error: "Shared storage is temporarily unavailable." }, { status: 503 });
  }
}
