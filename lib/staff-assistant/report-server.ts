/* Server-only data loader for chatbot reports. Reads the same stores
 * the pages use: billing shared records (akshaya_shared_records via
 * the billing-storage keys), staff_attendance, feature_permissions.
 * Read-only. Identity/role come from the verified session only. */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  canViewAllStaffCredits,
  CREDIT_ACCESS_KEY,
  CREDIT_ACCESS_ROW_ID,
  hasFeatureAccess,
  mergePermissions,
} from "../feature-permissions.ts";
import { presentAttendance } from "../attendance-server.ts";
import type { ReportActor, ReportData } from "./report.ts";

function db(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface ReportContext {
  actor: ReportActor;
  /** false only when permissions loaded AND chatbot toggle is OFF. */
  chatbotAllowed: boolean;
  /** false when the database could not be read (fail closed on data). */
  dataAvailable: boolean;
  data: ReportData;
}

const EMPTY: ReportData = {
  performanceRecords: [],
  serviceEntries: [],
  creditBills: [],
  attendance: [],
};

export async function loadReportContext(session: {
  username: string;
  role: string;
}): Promise<ReportContext> {
  const actor: ReportActor = {
    username: session.username,
    role: session.role,
    canViewAllCredits: false,
  };
  const client = db();
  if (!client) {
    return { actor, chatbotAllowed: true, dataAvailable: false, data: EMPTY };
  }
  try {
    const [shared, attendance, permRow, legacyRow] = await Promise.all([
      client
        .from("akshaya_shared_records")
        .select("storage_key, payload")
        .in("storage_key", ["performanceRecords", "serviceEntries", "smart_akshaya_bills"])
        .order("updated_at", { ascending: true }),
      client
        .from("staff_attendance")
        .select("*")
        .order("attendance_date", { ascending: false })
        .limit(2000),
      client.from("feature_permissions").select("permissions").eq("id", 1).maybeSingle(),
      client
        .from("feature_permissions")
        .select("permissions")
        .eq("id", CREDIT_ACCESS_ROW_ID)
        .maybeSingle(),
    ]);
    if (shared.error) throw shared.error;

    const data: ReportData = { ...EMPTY, performanceRecords: [], serviceEntries: [], creditBills: [], attendance: [] };
    for (const row of shared.data ?? []) {
      if (row.storage_key === "performanceRecords") data.performanceRecords.push(row.payload);
      else if (row.storage_key === "serviceEntries") data.serviceEntries.push(row.payload);
      else if (row.storage_key === "smart_akshaya_bills") data.creditBills.push(row.payload);
    }
    if (!attendance.error && Array.isArray(attendance.data)) {
      data.attendance = attendance.data.map(presentAttendance);
    }

    const permissions = mergePermissions(permRow.data?.permissions);
    const legacy = legacyRow.data?.permissions as any;
    actor.canViewAllCredits = canViewAllStaffCredits(
      permissions,
      session.role,
      legacy?.storageKey === CREDIT_ACCESS_KEY && legacy?.data?.accountantCanViewAll === true,
    );
    const chatbotAllowed = permRow.error
      ? true // permissions unreadable: client gate already applied
      : hasFeatureAccess(permissions, "Staff AI Chatbot", session.role);

    return { actor, chatbotAllowed, dataAvailable: true, data };
  } catch (error) {
    console.error("Chatbot report data load failed", error);
    return { actor, chatbotAllowed: true, dataAvailable: false, data: EMPTY };
  }
}

/** Light permissions-only load for chatbot tool-control: the feature
 *  toggles + whether the chatbot itself is allowed for this role.
 *  Unreadable DB -> registry defaults (client gate already applied). */
export async function loadChatbotPermissions(session: {
  username: string;
  role: string;
}): Promise<{ permissions: ReturnType<typeof mergePermissions>; chatbotAllowed: boolean }> {
  const client = db();
  if (!client) return { permissions: mergePermissions(null), chatbotAllowed: true };
  try {
    const { data, error } = await client
      .from("feature_permissions")
      .select("permissions")
      .eq("id", 1)
      .maybeSingle();
    if (error) throw error;
    const permissions = mergePermissions(data?.permissions);
    return {
      permissions,
      chatbotAllowed: hasFeatureAccess(permissions, "Staff AI Chatbot", session.role),
    };
  } catch (error) {
    console.error("Chatbot permissions load failed", error);
    return { permissions: mergePermissions(null), chatbotAllowed: true };
  }
}
