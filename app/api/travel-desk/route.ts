import { NextResponse } from "next/server";
import {
  defaultServiceCharge,
  modeEnabled,
  validateTravelRequest,
} from "@/lib/travel-desk-core";
import {
  TRAVEL_TABLE,
  isSetupMissing,
  readTravelSettings,
  rowToRequest,
  travelDb,
  travelSetupRequired,
} from "@/lib/travel-desk-server";

/* Travel Desk public API (2027-01-01).
 * GET  public: which modes are on + whether setup is done (the
 *      customer page and homepage card use this; no customer data).
 * POST public: one booking request. Server-validated, honeypot,
 *      IP rate limit (income-affidavit pattern) + per-mobile daily
 *      cap. No payment, no ID/passport upload — staff call back on
 *      WhatsApp with the quote. */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const SETUP_MESSAGE =
  "ടിക്കറ്റ് ബുക്കിംഗ് online request ഇപ്പോൾ തുടങ്ങിയിട്ടില്ല. ദയവായി centre-ലേക്ക് വിളിക്കൂ അല്ലെങ്കിൽ WhatsApp ചെയ്യൂ.";

function limited(request: Request): boolean {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  const bucket: Map<string, { count: number; start: number }> =
    (globalThis as any).__travelDeskRateLimit ||
    ((globalThis as any).__travelDeskRateLimit = new Map());
  const old = bucket.get(ip);
  if (!old || now - old.start > 10 * 60_000) bucket.set(ip, { count: 1, start: now });
  else {
    old.count++;
    if (old.count > 8) return true;
  }
  return false;
}

export async function GET() {
  const settings = await readTravelSettings();
  const db = travelDb();
  const setupRequired = db ? await travelSetupRequired(db) : true;
  return NextResponse.json(
    {
      setupRequired,
      modes: {
        bus: settings.busEnabled,
        train: settings.trainEnabled,
        flight: settings.flightEnabled,
      },
    },
    { headers: NO_STORE },
  );
}

export async function POST(request: Request) {
  if (limited(request)) {
    return NextResponse.json(
      { error: "കുറച്ച് സമയത്തിനുള്ളിൽ ഒരുപാട് request അയച്ചു. കുറച്ച് കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കൂ." },
      { status: 429, headers: NO_STORE },
    );
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request വായിക്കാൻ കഴിഞ്ഞില്ല." }, { status: 400, headers: NO_STORE });
  }
  const validated = validateTravelRequest(body);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400, headers: NO_STORE });
  }
  const input = validated.value;

  const settings = await readTravelSettings();
  if (!modeEnabled(settings, input.mode)) {
    return NextResponse.json(
      { error: "ഈ ticket service ഇപ്പോൾ നിർത്തിവെച്ചിരിക്കുകയാണ്. Centre-ലേക്ക് വിളിക്കൂ." },
      { status: 403, headers: NO_STORE },
    );
  }

  const db = travelDb();
  if (!db) {
    return NextResponse.json({ error: SETUP_MESSAGE, setupRequired: true }, { status: 503, headers: NO_STORE });
  }

  try {
    // Per-mobile daily cap: one customer needs a few requests at
    // most; this stops form spam without bothering real customers.
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { count, error: countError } = await db
      .from(TRAVEL_TABLE)
      .select("id", { count: "exact", head: true })
      .eq("mobile", input.mobile)
      .gte("created_at", since);
    if (countError) throw countError;
    if ((count ?? 0) >= 5) {
      return NextResponse.json(
        { error: "ഈ നമ്പറിൽ നിന്ന് ഇന്ന് ഒരുപാട് request വന്നു. Centre-ലേക്ക് വിളിച്ചാൽ മതി." },
        { status: 429, headers: NO_STORE },
      );
    }

    const { data: reference, error: refError } = await db.rpc(
      "travel_desk_next_reference",
    );
    if (refError) throw refError;

    const { data, error } = await db
      .from(TRAVEL_TABLE)
      .insert({
        reference: String(reference),
        mode: input.mode,
        customer_name: input.customerName,
        mobile: input.mobile,
        from_place: input.fromPlace,
        to_place: input.toPlace,
        travel_date: input.travelDate,
        return_date: input.returnDate,
        passengers: input.passengers,
        options: input.options,
        note: input.note,
        status: "new",
        service_charge: defaultServiceCharge(
          input.mode, input.options, input.passengers, settings,
        ),
      })
      .select("*")
      .single();
    if (error) throw error;

    const saved = rowToRequest(data);
    return NextResponse.json(
      { success: true, reference: saved.reference },
      { status: 201, headers: NO_STORE },
    );
  } catch (error) {
    if (isSetupMissing(error)) {
      return NextResponse.json(
        { error: SETUP_MESSAGE, setupRequired: true },
        { status: 503, headers: NO_STORE },
      );
    }
    console.error("[travel-desk] public submit failed:", error);
    return NextResponse.json(
      { error: "Request save ചെയ്യാൻ കഴിഞ്ഞില്ല. Centre-ലേക്ക് വിളിക്കൂ അല്ലെങ്കിൽ WhatsApp ചെയ്യൂ." },
      { status: 503, headers: NO_STORE },
    );
  }
}
