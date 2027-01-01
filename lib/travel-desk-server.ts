import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_TRAVEL_SETTINGS,
  sanitizeTravelSettings,
  type TravelRequest,
  type TravelSettings,
} from "./travel-desk-core";

/* Server side of Travel Desk (2027-01-01).
 * Settings live in akshaya_shared_records (storage_key
 * "travel-desk", visitors/mascot pattern — no SQL needed).
 * Requests live in public.travel_desk_requests (migration
 * 20270101_travel_desk.sql). Until that migration is run, every
 * request call reports setupRequired and the pages show an honest
 * "not started yet" state instead of crashing. RLS is on with no
 * policies: only this server (service role) touches the table, so
 * customer names/mobiles are never readable with the anon key. */

const STORAGE_KEY = "travel-desk";
const RECORD_ID = "settings";
export const TRAVEL_TABLE = "travel_desk_requests";

export function travelDb(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Table/function missing because the migration has not run yet. */
export function isSetupMissing(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  if (!e) return false;
  return (
    e.code === "42P01" || // undefined_table
    e.code === "42883" || // undefined_function
    e.code === "PGRST202" || // function not in schema cache
    e.code === "PGRST205" || // table not in schema cache
    /travel_desk/i.test(String(e.message || ""))
  );
}

export async function readTravelSettings(): Promise<TravelSettings> {
  const db = travelDb();
  if (!db) return DEFAULT_TRAVEL_SETTINGS;
  try {
    const { data, error } = await db
      .from("akshaya_shared_records")
      .select("payload")
      .eq("storage_key", STORAGE_KEY)
      .eq("record_id", RECORD_ID)
      .maybeSingle();
    if (error) throw error;
    return sanitizeTravelSettings(data?.payload ?? DEFAULT_TRAVEL_SETTINGS);
  } catch (error) {
    console.error("[travel-desk] settings read failed:", error);
    return DEFAULT_TRAVEL_SETTINGS;
  }
}

export async function saveTravelSettings(
  settings: TravelSettings,
  username: string,
): Promise<void> {
  const db = travelDb();
  if (!db) throw new Error("Settings database is not configured.");
  const { error } = await db.from("akshaya_shared_records").upsert(
    {
      storage_key: STORAGE_KEY,
      record_id: RECORD_ID,
      payload: settings,
      updated_at: new Date().toISOString(),
      updated_by: username,
    },
    { onConflict: "storage_key,record_id" },
  );
  if (error) throw error;
}

/* DB row (snake_case) -> API shape (camelCase, lib/travel-desk-core). */
export function rowToRequest(row: Record<string, any>): TravelRequest {
  return {
    id: String(row.id),
    reference: String(row.reference),
    mode: row.mode,
    customerName: String(row.customer_name || ""),
    mobile: String(row.mobile || ""),
    fromPlace: String(row.from_place || ""),
    toPlace: String(row.to_place || ""),
    travelDate: String(row.travel_date || ""),
    returnDate: row.return_date ? String(row.return_date) : null,
    passengers: Number(row.passengers) || 1,
    options: row.options && typeof row.options === "object" ? row.options : {},
    note: String(row.note || ""),
    status: row.status,
    fare: Number(row.fare) || 0,
    serviceCharge: Number(row.service_charge) || 0,
    portalCommission: Number(row.portal_commission) || 0,
    paymentMode: row.payment_mode === "gpay" ? "gpay" : "cash",
    pnr: String(row.pnr || ""),
    billId: String(row.bill_id || ""),
    idProofKept: row.id_proof_kept === true,
    displayBillNumber: String(row.display_bill_number || ""),
    handledBy: String(row.handled_by || ""),
    createdAt: String(row.created_at || ""),
    updatedAt: String(row.updated_at || ""),
    paidAt: row.paid_at ? String(row.paid_at) : null,
    bookedAt: row.booked_at ? String(row.booked_at) : null,
  };
}

/** Is the requests table there yet? (migration run?) */
export async function travelSetupRequired(db: SupabaseClient): Promise<boolean> {
  const { error } = await db.from(TRAVEL_TABLE).select("id").limit(1);
  if (!error) return false;
  if (isSetupMissing(error)) return true;
  console.error("[travel-desk] setup check failed:", error);
  return true;
}
