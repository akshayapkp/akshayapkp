/* Travel Desk — pure logic (2027-01-01, Irfan approved demo).
 *
 * Bus (KSRTC + private) / Train / Flight ticket booking REQUESTS:
 * the customer asks on the public Malayalam page, staff check seat
 * + fare on the agent portals (KSRTC official, redBus SeatSeller,
 * Akbar/Riya B2B, IRCTC agent), quote on WhatsApp, take payment at
 * the centre / UPI, book, and send the ticket. There is no free
 * booking API for any of the three, so this is a request desk, not
 * instant self-booking — the pages must never promise otherwise
 * (waitlist/Tatkal especially: no guarantee, ever).
 *
 * Money: fare is pass-through (department fee), service charge is
 * centre income, portal commission (CSC/portal pays the centre,
 * entered by staff, often known only after booking) is centre
 * income recorded on the bill — it is NEVER added to the customer
 * total or the WhatsApp quote. Train service charge is capped by IRCTC agent
 * rules: ₹20 non-AC / ₹40 AC per PNR — enforced here and again on
 * the server, whatever the client sends.
 */

export type TravelMode = "bus" | "train" | "flight";
export type TravelStatus =
  | "new" | "checking" | "quote" | "paid" | "booked" | "sent" | "cancelled";
export type PaymentMode = "cash" | "gpay";

export interface TravelOptions {
  busType?: string;      // KSRTC | Private Bus | ഏതായാലും മതി | AC / Sleeper
  trainClass?: string;   // Sleeper | 3AC | 2AC | Chair Car
  quota?: string;        // General | Tatkal | Ladies | Senior Citizen
  tripType?: string;     // One Way | Round Trip
  passportReady?: boolean;
}

export interface TravelRequest {
  id: string;
  reference: string;
  mode: TravelMode;
  customerName: string;
  mobile: string;
  fromPlace: string;
  toPlace: string;
  travelDate: string;
  returnDate: string | null;
  passengers: number;
  options: TravelOptions;
  note: string;
  status: TravelStatus;
  fare: number;
  serviceCharge: number;
  /** Commission the portal (CSC Safar etc.) pays the centre for
   *  this booking, entered by staff (Irfan, 2027-01-01). Centre
   *  income only — never part of the customer total/quote. */
  portalCommission: number;
  paymentMode: PaymentMode;
  pnr: string;
  billId: string;
  /** CSC/IRCTC agent rule: customer written/electronic request +
   *  ID proof copy kept for 6 months (₹5,000+taxes penalty per case
   *  otherwise). Staff tick before/at booking; ID images are never
   *  collected through the public form. */
  idProofKept: boolean;
  displayBillNumber: string;
  handledBy: string;
  createdAt: string;
  updatedAt: string;
  paidAt: string | null;
  bookedAt: string | null;
}

export interface TravelSettings {
  busEnabled: boolean;
  trainEnabled: boolean;
  flightEnabled: boolean;
  /** Bell + sound on the staff tool when a new request arrives. */
  bellSound: boolean;
  /** SMS to customer on quote/ticket. Wired only when the SMS
   *  feature branch is merged; until then the settings page shows
   *  an honest not-set-up state and nothing is sent. */
  smsEnabled: boolean;
  /** Centre service charge, bus (per ticket). */
  busCharge: number;
  /** Centre service charge, flight (per passenger). */
  flightCharge: number;
}

export const DEFAULT_TRAVEL_SETTINGS: TravelSettings = {
  busEnabled: true,
  trainEnabled: true,
  flightEnabled: true,
  bellSound: true,
  smsEnabled: false,
  busCharge: 30,
  flightCharge: 200,
};

const clampMoney = (v: unknown, max: number): number => {
  const n = Math.round((Number(v) || 0) * 100) / 100;
  return Math.min(max, Math.max(0, n));
};

export function sanitizeTravelSettings(raw: unknown): TravelSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_TRAVEL_SETTINGS;
  return {
    busEnabled: typeof r.busEnabled === "boolean" ? r.busEnabled : d.busEnabled,
    trainEnabled: typeof r.trainEnabled === "boolean" ? r.trainEnabled : d.trainEnabled,
    flightEnabled: typeof r.flightEnabled === "boolean" ? r.flightEnabled : d.flightEnabled,
    bellSound: typeof r.bellSound === "boolean" ? r.bellSound : d.bellSound,
    smsEnabled: r.smsEnabled === true,
    busCharge: r.busCharge === undefined ? d.busCharge : clampMoney(r.busCharge, 5000),
    flightCharge: r.flightCharge === undefined ? d.flightCharge : clampMoney(r.flightCharge, 10000),
  };
}

export const modeEnabled = (s: TravelSettings, mode: TravelMode): boolean =>
  mode === "bus" ? s.busEnabled : mode === "train" ? s.trainEnabled : s.flightEnabled;

export const MODE_ICON: Record<TravelMode, string> = { bus: "🚌", train: "🚆", flight: "✈️" };
export const MODE_LABEL: Record<TravelMode, string> = {
  bus: "Bus Ticket", train: "Train Ticket", flight: "Flight Ticket",
};

export const STATUS_LABEL: Record<TravelStatus, string> = {
  new: "🔴 പുതിയത്",
  checking: "🔎 Check ചെയ്യുന്നു",
  quote: "💬 Quote അയച്ചു",
  paid: "💰 പൈസ കിട്ടി",
  booked: "🎫 Booked",
  sent: "✅ Ticket അയച്ചു",
  cancelled: "✖ Cancelled",
};

export const BUS_TYPES = ["KSRTC", "Private Bus", "ഏതായാലും മതി", "AC / Sleeper"];
export const TRAIN_CLASSES = ["Sleeper", "3AC", "2AC", "Chair Car"];
export const TRAIN_QUOTAS = ["General", "Tatkal", "Ladies", "Senior Citizen"];
export const TRIP_TYPES = ["One Way", "Round Trip"];
const AC_CLASSES = new Set(["3AC", "2AC", "Chair Car"]);

/** IRCTC agent service-charge cap per PNR: ₹20 non-AC, ₹40 AC. */
export function trainChargeCap(trainClass: string | undefined): number {
  return AC_CLASSES.has(String(trainClass || "")) ? 40 : 20;
}

/** Default centre service charge for a fresh request. */
export function defaultServiceCharge(
  mode: TravelMode,
  options: TravelOptions,
  passengers: number,
  settings: TravelSettings,
): number {
  if (mode === "bus") return settings.busCharge;
  if (mode === "flight") return settings.flightCharge * Math.max(1, passengers || 1);
  return trainChargeCap(options.trainClass);
}

/** Server-side charge guard: train can never exceed the IRCTC cap,
 *  whatever the client sends. */
export function enforceServiceCharge(
  mode: TravelMode,
  options: TravelOptions,
  charge: unknown,
): number {
  const n = clampMoney(charge, 100000);
  if (mode === "train") return Math.min(n, trainChargeCap(options.trainClass));
  return n;
}

/** Portal commission guard: non-negative, sane cap, exact paise.
 *  Returns null for invalid input so the server can reject it
 *  instead of silently storing a wrong figure. */
export const PORTAL_COMMISSION_MAX = 100000;
export function sanitizePortalCommission(v: unknown): number | null {
  if (v === "" || v === null || v === undefined) return 0;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > PORTAL_COMMISSION_MAX) return null;
  return Math.round(n * 100) / 100;
}

export const requestTotal = (r: Pick<TravelRequest, "fare" | "serviceCharge">): number =>
  Math.round(((Number(r.fare) || 0) + (Number(r.serviceCharge) || 0)) * 100) / 100;

export const formatRupees = (n: number): string =>
  "₹" + (Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

/* ---------------- validation (public form) ---------------- */

export interface TravelRequestInput {
  mode: TravelMode;
  customerName: string;
  mobile: string;
  fromPlace: string;
  toPlace: string;
  travelDate: string;
  returnDate: string | null;
  passengers: number;
  options: TravelOptions;
  note: string;
}

/** Normalise an Indian mobile to 10 digits, or "" when invalid. */
export function normalizeIndianMobile(raw: unknown): string {
  let digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : "";
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export function istDateKey(date = new Date()): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const isDateKey = (v: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z"));

const cleanText = (v: unknown, max: number): string =>
  String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Validate a public submission. Returns { ok, value } or
 * { ok:false, error } with a customer-readable Malayalam message.
 * `todayKey` is injectable for tests.
 */
export function validateTravelRequest(
  raw: unknown,
  todayKey: string = istDateKey(),
): { ok: true; value: TravelRequestInput } | { ok: false; error: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  // Honeypot: real customers never fill the hidden "website" field.
  if (String(r.website ?? "").trim() !== "") {
    return { ok: false, error: "Request അയക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കൂ." };
  }
  const mode = r.mode as TravelMode;
  if (!["bus", "train", "flight"].includes(mode)) {
    return { ok: false, error: "Bus / Train / Flight — ഒന്ന് തിരഞ്ഞെടുക്കൂ." };
  }
  const customerName = cleanText(r.customerName, 80);
  if (customerName.length < 2) return { ok: false, error: "നിങ്ങളുടെ പേര് എഴുതൂ." };
  const mobile = normalizeIndianMobile(r.mobile);
  if (!mobile) return { ok: false, error: "ശരിയായ 10 അക്ക WhatsApp നമ്പർ കൊടുക്കൂ." };
  const fromPlace = cleanText(r.fromPlace, 80);
  const toPlace = cleanText(r.toPlace, 80);
  if (fromPlace.length < 2 || toPlace.length < 2) {
    return { ok: false, error: "എവിടെ നിന്ന്, എവിടേക്ക് എന്ന് എഴുതൂ." };
  }
  if (fromPlace.toLowerCase() === toPlace.toLowerCase()) {
    return { ok: false, error: "തുടങ്ങുന്ന സ്ഥലവും എത്തുന്ന സ്ഥലവും ഒന്നാകരുത്." };
  }
  const travelDate = String(r.travelDate ?? "");
  if (!isDateKey(travelDate)) return { ok: false, error: "യാത്രാ തീയതി തിരഞ്ഞെടുക്കൂ." };
  if (travelDate < todayKey) return { ok: false, error: "കഴിഞ്ഞ തീയതി തിരഞ്ഞെടുക്കാൻ പറ്റില്ല." };
  let returnDate: string | null = null;
  if (r.returnDate) {
    returnDate = String(r.returnDate);
    if (!isDateKey(returnDate) || returnDate < travelDate) {
      return { ok: false, error: "മടക്കയാത്രാ തീയതി യാത്രാ തീയതിക്ക് ശേഷമായിരിക്കണം." };
    }
  }
  const passengers = Math.floor(Number(r.passengers) || 0);
  if (passengers < 1 || passengers > 20) {
    return { ok: false, error: "യാത്രക്കാരുടെ എണ്ണം ശരിയായി കൊടുക്കൂ (1–20)." };
  }
  const o = (r.options && typeof r.options === "object" ? r.options : {}) as Record<string, any>;
  const options: TravelOptions = {};
  if (mode === "bus") {
    options.busType = BUS_TYPES.includes(o.busType) ? o.busType : "ഏതായാലും മതി";
  } else if (mode === "train") {
    options.trainClass = TRAIN_CLASSES.includes(o.trainClass) ? o.trainClass : "Sleeper";
    options.quota = TRAIN_QUOTAS.includes(o.quota) ? o.quota : "General";
  } else {
    options.tripType = TRIP_TYPES.includes(o.tripType) ? o.tripType : "One Way";
    options.passportReady = o.passportReady === true;
    if (options.tripType === "Round Trip" && !returnDate) {
      return { ok: false, error: "Round Trip ആണെങ്കിൽ മടക്കയാത്രാ തീയതിയും കൊടുക്കൂ." };
    }
  }
  return {
    ok: true,
    value: {
      mode, customerName, mobile, fromPlace, toPlace,
      travelDate, returnDate, passengers, options,
      note: cleanText(r.note, 500),
    },
  };
}

/** One-line option summary shown to staff and in the WhatsApp quote. */
export function optionsLabel(r: Pick<TravelRequest, "mode" | "options">): string {
  const o = r.options || {};
  if (r.mode === "bus") return o.busType || "Bus";
  if (r.mode === "train") return `${o.trainClass || "Sleeper"} • ${o.quota || "General"}`;
  return `${o.tripType || "One Way"} • Passport: ${o.passportReady ? "Ready ആണ്" : "ഇല്ല / Domestic"}`;
}

/* ---------------- status flow ---------------- */

const TRANSITIONS: Record<TravelStatus, TravelStatus[]> = {
  new: ["checking", "quote", "cancelled"],
  checking: ["quote", "cancelled"],
  quote: ["checking", "paid", "cancelled"],
  paid: ["booked", "cancelled"],
  // After booking, money is in the ledger: no silent cancel here.
  // Refunds go through Service Entry edit/delete + a note, because
  // operator refund rules differ per ticket.
  booked: ["sent"],
  sent: [],
  cancelled: [],
};

export const canTransition = (from: TravelStatus, to: TravelStatus): boolean =>
  from === to || (TRANSITIONS[from] ?? []).includes(to);

/**
 * Guard a staff status change. Returns an error message (Malayalam,
 * staff-readable) or null when the change is allowed.
 */
export function statusChangeError(
  req: Pick<TravelRequest, "status" | "fare" | "pnr" | "idProofKept">,
  to: TravelStatus,
  patch: { fare?: number; pnr?: string; idProofKept?: boolean } = {},
): string | null {
  if (!canTransition(req.status, to)) {
    return `${STATUS_LABEL[req.status]} → ${STATUS_LABEL[to]} നേരിട്ട് മാറ്റാൻ പറ്റില്ല.`;
  }
  const fare = patch.fare !== undefined ? patch.fare : req.fare;
  if ((to === "quote" || to === "paid" || to === "booked") && !(Number(fare) > 0)) {
    return "ആദ്യം ticket fare എഴുതൂ — fare ഇല്ലാതെ quote / payment / booking പറ്റില്ല.";
  }
  if (to === "booked") {
    const pnr = String(patch.pnr ?? req.pnr ?? "").trim();
    if (!pnr) return "ആദ്യം PNR / ticket നമ്പർ എഴുതൂ — അതില്ലാതെ Booked ആക്കാൻ പറ്റില്ല.";
    const kept = patch.idProofKept !== undefined ? patch.idProofKept : req.idProofKept;
    if (!kept) {
      return "Customer request + ID proof copy സൂക്ഷിച്ചു എന്ന് tick ചെയ്യൂ — CSC/IRCTC നിയമപ്രകാരം 6 മാസം സൂക്ഷിക്കണം (ഇല്ലെങ്കിൽ ₹5,000+tax penalty).";
    }
  }
  return null;
}

/** Deterministic bill id: one booking = one bill, however many
 *  times Booked is clicked (idempotent Service Entry record). */
export const travelBillId = (reference: string): string => `TRAVEL-${reference}`;

/* ---------------- portal commission -> bill rows ---------------- */

export interface CommissionSyncOutcome {
  entries: any[];
  records: any[];
  found: boolean;
  changed: boolean;
}

/**
 * Pure core of edit-after-booked commission sync: set the portal
 * commission on the EXISTING bill rows (serviceEntries row field
 * `portalCommission`, performanceRecords row field `commission`),
 * same row ids, billVersion untouched, billUpdatedAt bumped so the
 * central union-merge prefers the edited row. Every other field —
 * fare, service charge, cash/UPI, wallet, customer total — is
 * carried over unchanged, and no row is added or removed, so a
 * second bill can never appear. Idempotent: same value in, no
 * change out. Inputs are not mutated.
 */
export function applyCommissionToBillRows(
  entries: any[],
  records: any[],
  reference: string,
  commission: number,
  now: number,
): CommissionSyncOutcome {
  const billId = travelBillId(reference);
  const value = Math.round(Math.max(0, Number(commission) || 0) * 100) / 100;
  let found = false;
  let changed = false;
  const nextEntries = (entries ?? []).map((e) => {
    if (String(e?.billId || "") !== billId) return e;
    found = true;
    if (Math.round((Number(e.portalCommission) || 0) * 100) / 100 === value) return e;
    changed = true;
    return { ...e, portalCommission: value, billUpdatedAt: now };
  });
  const nextRecords = (records ?? []).map((r) => {
    if (String(r?.billId || "") !== billId) return r;
    found = true;
    if (Math.round((Number(r.commission) || 0) * 100) / 100 === value) return r;
    changed = true;
    return { ...r, commission: value, billUpdatedAt: now };
  });
  return { entries: nextEntries, records: nextRecords, found, changed };
}

/* ---------------- WhatsApp quote ---------------- */

export function whatsappQuoteText(r: TravelRequest): string {
  const lines = [
    `നമസ്കാരം ${r.customerName} 🙏`,
    "AKSHAYA POOKIPARAMB-ൽ നിന്നാണ്.",
    "",
    `${MODE_ICON[r.mode]} ${r.fromPlace} → ${r.toPlace}`,
    `📅 ${r.travelDate}${r.returnDate ? ` • മടക്കം ${r.returnDate}` : ""} • ${r.passengers} യാത്രക്കാർ`,
    optionsLabel(r),
    "",
    `💰 ആകെ: ${formatRupees(requestTotal(r))} (ticket ${formatRupees(r.fare)} + service charge ${formatRupees(r.serviceCharge)})`,
    "",
    "ഈ വിലയ്ക്ക് book ചെയ്യണമെങ്കിൽ മറുപടി തരൂ. പൈസ centre-ലോ UPI വഴിയോ തരാം.",
    `Ref: ${r.reference}`,
  ];
  return lines.join("\n");
}

/* ---------------- customer SMS (merge hook 2027-01-01) ---------------- */

/** Short English SMS body variable for quote/booked/sent updates.
 *  Null for every other status — no SMS spam. The SMS module's
 *  master switch + DLT template still gate the actual send. */
export function travelSmsMessage(r: TravelRequest): string | null {
  const route = `${r.fromPlace} to ${r.toPlace} ${r.travelDate}`;
  if (r.status === "quote")
    return `Quote ready: ${route}, total Rs ${requestTotal(r)}. Please confirm. Ref ${r.reference}`;
  if (r.status === "booked")
    return `Booked: ${route}.${r.pnr ? ` PNR/Ticket ${r.pnr}.` : ""} Ref ${r.reference}`;
  if (r.status === "sent")
    return `Ticket sent on WhatsApp: ${route}.${r.pnr ? ` PNR/Ticket ${r.pnr}.` : ""} Ref ${r.reference}`;
  return null;
}

/* ---------------- staff stats ---------------- */

export interface TravelStats {
  newCount: number;
  quoteCount: number;
  bookedToday: number;
  collectionToday: number;
  /** Portal commission on tickets booked today (bookedAt day).
   *  Kept here so Website Analyzer counting can reuse it. */
  commissionToday: number;
}

export function travelStats(
  requests: TravelRequest[],
  todayKey: string = istDateKey(),
): TravelStats {
  const dayOf = (iso: string | null) => (iso ? istDateKey(new Date(iso)) : "");
  return {
    newCount: requests.filter((r) => r.status === "new").length,
    quoteCount: requests.filter((r) => r.status === "quote").length,
    bookedToday: requests.filter(
      (r) => (r.status === "booked" || r.status === "sent") && dayOf(r.bookedAt) === todayKey,
    ).length,
    // Money actually received today (paidAt stamped on Paid).
    collectionToday: Math.round(
      requests
        .filter((r) => ["paid", "booked", "sent"].includes(r.status) && dayOf(r.paidAt) === todayKey)
        .reduce((s, r) => s + requestTotal(r), 0) * 100,
    ) / 100,
    commissionToday: Math.round(
      requests
        .filter(
          (r) => (r.status === "booked" || r.status === "sent") && dayOf(r.bookedAt) === todayKey,
        )
        .reduce((s, r) => s + (Number(r.portalCommission) || 0), 0) * 100,
    ) / 100,
  };
}

export interface TravelCounting {
  requestsToday: number;
  requestsMonth: number;
  pendingNew: number;
  bookedToday: number;
  bookedMonth: number;
  collectionToday: number;
  collectionMonth: number;
  commissionToday: number;
  commissionMonth: number;
}

/** Website Analyzer counting (final-merge hook): bookings,
 *  collection and portal commission for today + this IST month. */
export function travelCounting(
  requests: TravelRequest[],
  todayKey: string = istDateKey(),
): TravelCounting {
  const monthKey = todayKey.slice(0, 7);
  const dayOf = (iso: string | null) => (iso ? istDateKey(new Date(iso)) : "");
  const inDay = (iso: string | null) => dayOf(iso) === todayKey;
  const inMonth = (iso: string | null) => dayOf(iso).startsWith(monthKey);
  const booked = requests.filter((r) => r.status === "booked" || r.status === "sent");
  const paid = requests.filter((r) => ["paid", "booked", "sent"].includes(r.status));
  const money = (rows: TravelRequest[], pick: (r: TravelRequest) => number) =>
    Math.round(rows.reduce((sum, r) => sum + pick(r), 0) * 100) / 100;
  return {
    requestsToday: requests.filter((r) => inDay(r.createdAt)).length,
    requestsMonth: requests.filter((r) => inMonth(r.createdAt)).length,
    pendingNew: requests.filter((r) => r.status === "new").length,
    bookedToday: booked.filter((r) => inDay(r.bookedAt)).length,
    bookedMonth: booked.filter((r) => inMonth(r.bookedAt)).length,
    collectionToday: money(paid.filter((r) => inDay(r.paidAt)), requestTotal),
    collectionMonth: money(paid.filter((r) => inMonth(r.paidAt)), requestTotal),
    commissionToday: money(booked.filter((r) => inDay(r.bookedAt)), (r) => Number(r.portalCommission) || 0),
    commissionMonth: money(booked.filter((r) => inMonth(r.bookedAt)), (r) => Number(r.portalCommission) || 0),
  };
}

/** Reference shown to the customer: TD-YYYY-#### (sequence from DB). */
export const formatReference = (year: number, seq: number): string =>
  `TD-${year}-${String(seq).padStart(4, "0")}`;
