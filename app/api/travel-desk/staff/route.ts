import { NextResponse } from "next/server";
import { getResumeSession, type ResumeSession } from "@/lib/resume-auth";
import { canAccessTool, mergePermissions } from "@/lib/feature-permissions";
import {
  enforceServiceCharge,
  sanitizePortalCommission,
  sanitizeTravelSettings,
  MODE_LABEL,
  statusChangeError,
  travelBillId,
  travelSmsMessage,
  travelStats,
  type TravelStatus,
} from "@/lib/travel-desk-core";
import {
  TRAVEL_TABLE,
  isSetupMissing,
  readTravelSettings,
  rowToRequest,
  saveTravelSettings,
  travelDb,
  travelSetupRequired,
} from "@/lib/travel-desk-server";
import { sendSms } from "@/lib/sms-server";

/* Travel Desk staff API (2027-01-01).
 * GET   staff: requests + stats + settings (Feature Permissions:
 *       Travel Desk toggle AND Tools master switch, visitors pattern).
 * PATCH staff: update one request (fare / service charge / portal
 *       commission / payment mode / PNR / status). Portal commission
 *       is centre income from CSC/portal, validated here, and never
 *       part of the customer total. It may be entered/edited after
 *       Booked (often known only later); the client then syncs it
 *       onto the existing Service Entry bill, never a second bill. Status flow, fare-required, PNR-required
 *       and the IRCTC train charge cap are enforced HERE, whatever
 *       the client sends. Booked is idempotent: a repeat Booked on an
 *       already-booked request returns it unchanged, so the Service
 *       Entry bill (deterministic TRAVEL-<reference>) is created once.
 * PUT   admin: settings save (mode on/off, bell, SMS, charges). */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const FEATURE = "Travel Desk";
const STATUSES: TravelStatus[] = [
  "new", "checking", "quote", "paid", "booked", "sent", "cancelled",
];

async function staffSession(): Promise<ResumeSession | null> {
  try {
    return await getResumeSession();
  } catch {
    return null;
  }
}

async function allowed(session: ResumeSession): Promise<boolean> {
  if (String(session.role).toLowerCase() === "admin") return true;
  const db = travelDb();
  if (!db) return false;
  try {
    const { data } = await db
      .from("feature_permissions")
      .select("permissions")
      .eq("id", 1)
      .maybeSingle();
    return canAccessTool(mergePermissions(data?.permissions), FEATURE, session.role);
  } catch {
    return false;
  }
}

const deny = (status: number, error: string) =>
  NextResponse.json({ error }, { status, headers: NO_STORE });

export async function GET() {
  const session = await staffSession();
  if (!session) return deny(401, "Please sign in again.");
  if (!(await allowed(session))) {
    return deny(403, "Travel Desk access is OFF for your login. Ask admin to enable it in Feature Permissions.");
  }
  const settings = await readTravelSettings();
  const db = travelDb();
  if (!db || (await travelSetupRequired(db))) {
    return NextResponse.json(
      { setupRequired: true, requests: [], stats: travelStats([]), settings },
      { headers: NO_STORE },
    );
  }
  const { data, error } = await db
    .from(TRAVEL_TABLE)
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) {
    if (isSetupMissing(error)) {
      return NextResponse.json(
        { setupRequired: true, requests: [], stats: travelStats([]), settings },
        { headers: NO_STORE },
      );
    }
    console.error("[travel-desk] staff list failed:", error);
    return deny(503, "Requests load ചെയ്യാൻ കഴിഞ്ഞില്ല. Refresh ചെയ്ത് നോക്കൂ.");
  }
  const requests = (data ?? []).map(rowToRequest);
  return NextResponse.json(
    { setupRequired: false, requests, stats: travelStats(requests), settings },
    { headers: NO_STORE },
  );
}

export async function PATCH(request: Request) {
  const session = await staffSession();
  if (!session) return deny(401, "Please sign in again.");
  if (!(await allowed(session))) {
    return deny(403, "Travel Desk access is OFF for your login. Ask admin to enable it in Feature Permissions.");
  }
  const db = travelDb();
  if (!db) return deny(503, "Travel Desk setup കഴിഞ്ഞിട്ടില്ല (migration run ചെയ്യണം).");

  let body: any;
  try {
    body = await request.json();
  } catch {
    return deny(400, "Invalid request.");
  }
  const id = String(body?.id || "");
  if (!id) return deny(400, "Request id missing.");

  const { data: row, error: readError } = await db
    .from(TRAVEL_TABLE)
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (readError) {
    if (isSetupMissing(readError)) return deny(503, "Travel Desk setup കഴിഞ്ഞിട്ടില്ല (migration run ചെയ്യണം).");
    console.error("[travel-desk] staff read failed:", readError);
    return deny(503, "Request load ചെയ്യാൻ കഴിഞ്ഞില്ല.");
  }
  if (!row) return deny(404, "Request കണ്ടില്ല. Refresh ചെയ്ത് നോക്കൂ.");
  const current = rowToRequest(row);

  const patch: Record<string, unknown> = {
    handled_by: session.username,
    updated_at: new Date().toISOString(),
  };
  if (body.fare !== undefined) {
    const fare = Math.round((Number(body.fare) || 0) * 100) / 100;
    if (fare < 0 || fare > 1000000) return deny(400, "Fare ശരിയായി എഴുതൂ.");
    patch.fare = fare;
  }
  if (body.serviceCharge !== undefined) {
    // Train cap enforced server-side, whatever the client sent.
    patch.service_charge = enforceServiceCharge(
      current.mode, current.options, body.serviceCharge,
    );
  }
  if (body.portalCommission !== undefined) {
    const commission = sanitizePortalCommission(body.portalCommission);
    if (commission === null) {
      return deny(400, "Portal commission ശരിയായി എഴുതൂ (0 അല്ലെങ്കിൽ അതിൽ കൂടുതൽ).");
    }
    patch.portal_commission = commission;
  }
  if (body.paymentMode !== undefined) {
    if (!["cash", "gpay"].includes(body.paymentMode)) return deny(400, "Payment mode ശരിയല്ല.");
    patch.payment_mode = body.paymentMode;
  }
  if (body.pnr !== undefined) patch.pnr = String(body.pnr || "").trim().slice(0, 60);
  if (body.idProofKept !== undefined) patch.id_proof_kept = body.idProofKept === true;
  if (body.displayBillNumber !== undefined) {
    patch.display_bill_number = String(body.displayBillNumber || "").trim().slice(0, 40);
  }

  if (body.status !== undefined) {
    const to = body.status as TravelStatus;
    if (!STATUSES.includes(to)) return deny(400, "Status ശരിയല്ല.");
    // Idempotent Booked: already booked/sent -> return as-is, so a
    // double click (or second PC) never creates a second bill.
    if (to === "booked" && (current.status === "booked" || current.status === "sent")) {
      // Still honour a commission entered/edited after booking —
      // that is the common case — without touching anything else.
      if (patch.portal_commission !== undefined
          && patch.portal_commission !== current.portalCommission) {
        const { data: updated, error: updateError } = await db
          .from(TRAVEL_TABLE)
          .update({
            portal_commission: patch.portal_commission,
            handled_by: session.username,
            updated_at: new Date().toISOString(),
          })
          .eq("id", id)
          .select("*")
          .single();
        if (updateError) {
          console.error("[travel-desk] commission update failed:", updateError);
          return deny(503, "Commission save ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കൂ.");
        }
        return NextResponse.json(
          { success: true, alreadyBooked: true, request: rowToRequest(updated) },
          { headers: NO_STORE },
        );
      }
      return NextResponse.json(
        { success: true, alreadyBooked: true, request: current },
        { headers: NO_STORE },
      );
    }
    const error = statusChangeError(current, to, {
      fare: patch.fare !== undefined ? Number(patch.fare) : undefined,
      pnr: patch.pnr !== undefined ? String(patch.pnr) : undefined,
      idProofKept: patch.id_proof_kept !== undefined ? patch.id_proof_kept === true : undefined,
    });
    if (error) return deny(400, error);
    patch.status = to;
    if (to === "paid" && !current.paidAt) patch.paid_at = new Date().toISOString();
    if (to === "booked") {
      patch.booked_at = new Date().toISOString();
      if (!current.paidAt) patch.paid_at = patch.booked_at;
      patch.bill_id = travelBillId(current.reference);
    }
  }

  const { data: updated, error: updateError } = await db
    .from(TRAVEL_TABLE)
    .update(patch)
    .eq("id", id)
    .select("*")
    .single();
  if (updateError) {
    console.error("[travel-desk] staff update failed:", updateError);
    return deny(503, "Save ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കൂ.");
  }
  const saved = rowToRequest(updated);
  // Customer SMS on quote/booked/sent (final-merge hook): only on a
  // real status change, only when the Travel Desk SMS toggle is ON,
  // and the SMS module still enforces master switch/key/DLT/cap.
  // A blocked/failed SMS never fails the save — staff see smsNote.
  let smsNote: string | undefined;
  if (patch.status !== undefined && patch.status !== current.status) {
    const message = travelSmsMessage(saved);
    if (message) {
      try {
        const settings = await readTravelSettings();
        if (settings.smsEnabled) {
          const result = await sendSms(
            {
              type: "travel_update",
              recipients: [{ name: saved.customerName, mobile: saved.mobile }],
              vars: { name: saved.customerName, service: MODE_LABEL[saved.mode], message },
            },
            {
              name: session.username,
              role: String(session.role || ""),
              isAdmin: String(session.role).toLowerCase() === "admin",
            },
          );
          smsNote = result.ok
            ? "Customer-ന് SMS അയച്ചു."
            : `SMS പോയില്ല: ${result.message}`;
        }
      } catch (err) {
        console.error("[travel-desk] customer SMS failed:", err);
        smsNote = "SMS അയക്കാൻ കഴിഞ്ഞില്ല (save ശരിയായി). SMS Settings പരിശോധിക്കൂ.";
      }
    }
  }
  return NextResponse.json(
    { success: true, request: saved, ...(smsNote ? { smsNote } : {}) },
    { headers: NO_STORE },
  );
}

export async function PUT(request: Request) {
  const session = await staffSession();
  if (!session) return deny(401, "Please sign in again.");
  if (String(session.role).toLowerCase() !== "admin") {
    return deny(403, "Admin access required.");
  }
  let body: any;
  try {
    body = await request.json();
  } catch {
    return deny(400, "Invalid request.");
  }
  const settings = sanitizeTravelSettings(body?.settings);
  try {
    await saveTravelSettings(settings, session.username);
  } catch (error) {
    console.error("[travel-desk] settings save failed:", error);
    return deny(503, "Settings save ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കൂ.");
  }
  return NextResponse.json({ success: true, settings }, { headers: NO_STORE });
}
