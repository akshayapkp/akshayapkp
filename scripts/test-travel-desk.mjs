/* Dummy-data logic tests for Travel Desk (2027-01-01).
   Run: node scripts/test-travel-desk.mjs */
import assert from "node:assert";
import {
  DEFAULT_TRAVEL_SETTINGS,
  applyCommissionToBillRows,
  sanitizePortalCommission,
  canTransition,
  defaultServiceCharge,
  enforceServiceCharge,
  formatReference,
  normalizeIndianMobile,
  optionsLabel,
  requestTotal,
  sanitizeTravelSettings,
  statusChangeError,
  trainChargeCap,
  travelBillId,
  travelCounting,
  travelSmsMessage,
  travelStats,
  validateTravelRequest,
  whatsappQuoteText,
} from "../lib/travel-desk-core.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const TODAY = "2027-01-01";
const base = {
  mode: "bus", customerName: "Demo Customer", mobile: "9876543210",
  fromPlace: "Malappuram", toPlace: "Bengaluru", travelDate: "2027-01-10",
  returnDate: null, passengers: 2, options: { busType: "KSRTC" }, note: "",
};

check("valid bus request passes, options whitelisted", () => {
  const v = validateTravelRequest(base, TODAY);
  assert.equal(v.ok, true);
  assert.equal(v.value.options.busType, "KSRTC");
  const bad = validateTravelRequest(
    { ...base, options: { busType: "<script>" } }, TODAY);
  assert.equal(bad.value.options.busType, "ഏതായാലും മതി");
});

check("mobile: Indian 10-digit only, +91/0 normalised", () => {
  assert.equal(normalizeIndianMobile("+91 98765 43210"), "9876543210");
  assert.equal(normalizeIndianMobile("09876543210"), "9876543210");
  assert.equal(normalizeIndianMobile("1234567890"), "");
  assert.equal(normalizeIndianMobile("98765"), "");
  assert.equal(validateTravelRequest({ ...base, mobile: "12345" }, TODAY).ok, false);
});

check("validation rejects honeypot, past date, same place, bad pax", () => {
  assert.equal(validateTravelRequest({ ...base, website: "spam" }, TODAY).ok, false);
  assert.equal(validateTravelRequest({ ...base, travelDate: "2026-12-31" }, TODAY).ok, false);
  assert.equal(validateTravelRequest({ ...base, toPlace: "malappuram" }, TODAY).ok, false);
  assert.equal(validateTravelRequest({ ...base, passengers: 0 }, TODAY).ok, false);
  assert.equal(validateTravelRequest({ ...base, passengers: 21 }, TODAY).ok, false);
  assert.equal(validateTravelRequest(
    { ...base, returnDate: "2027-01-09" }, TODAY).ok, false);
});

check("flight round trip needs return date; train options default", () => {
  const f = { ...base, mode: "flight", options: { tripType: "Round Trip", passportReady: true } };
  assert.equal(validateTravelRequest(f, TODAY).ok, false);
  assert.equal(validateTravelRequest({ ...f, returnDate: "2027-01-20" }, TODAY).ok, true);
  const t = validateTravelRequest({ ...base, mode: "train", options: {} }, TODAY);
  assert.deepEqual(t.value.options, { trainClass: "Sleeper", quota: "General" });
});

check("train charge cap ₹20 non-AC / ₹40 AC, enforced", () => {
  assert.equal(trainChargeCap("Sleeper"), 20);
  assert.equal(trainChargeCap("3AC"), 40);
  assert.equal(trainChargeCap("Chair Car"), 40);
  assert.equal(enforceServiceCharge("train", { trainClass: "Sleeper" }, 500), 20);
  assert.equal(enforceServiceCharge("train", { trainClass: "2AC" }, 500), 40);
  assert.equal(enforceServiceCharge("train", { trainClass: "2AC" }, 30), 30);
  assert.equal(enforceServiceCharge("bus", {}, 500), 500);
  assert.equal(enforceServiceCharge("flight", {}, -50), 0);
});

check("default charges: bus per ticket, flight per passenger, train cap", () => {
  const s = DEFAULT_TRAVEL_SETTINGS;
  assert.equal(defaultServiceCharge("bus", {}, 4, s), 30);
  assert.equal(defaultServiceCharge("flight", {}, 3, s), 600);
  assert.equal(defaultServiceCharge("train", { trainClass: "Sleeper" }, 4, s), 20);
  assert.equal(defaultServiceCharge("train", { trainClass: "3AC" }, 4, s), 40);
});

check("total calc exact paise", () => {
  assert.equal(requestTotal({ fare: 1150.5, serviceCharge: 30 }), 1180.5);
  assert.equal(requestTotal({ fare: 0, serviceCharge: 0 }), 0);
});

check("status flow forward only, cancel only before booked", () => {
  assert.equal(canTransition("new", "checking"), true);
  assert.equal(canTransition("new", "quote"), true);
  assert.equal(canTransition("new", "booked"), false);
  assert.equal(canTransition("quote", "paid"), true);
  assert.equal(canTransition("paid", "booked"), true);
  assert.equal(canTransition("booked", "sent"), true);
  assert.equal(canTransition("booked", "cancelled"), false);
  assert.equal(canTransition("sent", "cancelled"), false);
  assert.equal(canTransition("paid", "cancelled"), true);
});

check("booked needs fare + PNR + ID-proof tick", () => {
  const req = { status: "paid", fare: 1000, pnr: "", idProofKept: false };
  assert.ok(statusChangeError(req, "booked"));
  assert.ok(statusChangeError(req, "booked", { pnr: "4521000001" }));
  assert.equal(
    statusChangeError(req, "booked", { pnr: "4521000001", idProofKept: true }), null);
  assert.ok(statusChangeError({ ...req, fare: 0 }, "quote"));
  assert.equal(statusChangeError(
    { status: "new", fare: 500, pnr: "", idProofKept: false }, "quote"), null);
});

check("deterministic bill id = idempotent booked entry", () => {
  assert.equal(travelBillId("TD-2027-1043"), "TRAVEL-TD-2027-1043");
  assert.equal(travelBillId("TD-2027-1043"), travelBillId("TD-2027-1043"));
  assert.equal(formatReference(2027, 43), "TD-2027-0043");
});

check("whatsapp quote text carries route, total, reference", () => {
  const text = whatsappQuoteText({
    mode: "bus", customerName: "Demo", fromPlace: "Malappuram",
    toPlace: "Bengaluru", travelDate: "2027-01-10", returnDate: null,
    passengers: 1, options: { busType: "KSRTC" }, fare: 1150,
    serviceCharge: 30, reference: "TD-2027-1040",
  });
  assert.ok(text.includes("Malappuram → Bengaluru"));
  assert.ok(text.includes("₹1,180"));
  assert.ok(text.includes("TD-2027-1040"));
  assert.equal(optionsLabel({ mode: "train", options: { trainClass: "3AC", quota: "Tatkal" } }),
    "3AC • Tatkal");
});

check("stats: new/quote/booked-today/collection-today (IST)", () => {
  const mk = (status, paidAt, bookedAt, fare = 1000, serviceCharge = 30, portalCommission = 0) =>
    ({ status, paidAt, bookedAt, fare, serviceCharge, portalCommission });
  const stats = travelStats([
    mk("new", null, null),
    mk("quote", null, null),
    // 2027-01-01 10:00 IST = 04:30 UTC
    mk("booked", "2027-01-01T04:30:00Z", "2027-01-01T05:00:00Z", 1000, 30, 320),
    mk("sent", "2026-12-31T04:30:00Z", "2026-12-31T05:00:00Z", 1000, 30, 999),
    mk("paid", "2027-01-01T06:00:00Z", null, 500, 200),
    mk("cancelled", "2027-01-01T06:00:00Z", null),
  ], TODAY);
  assert.equal(stats.newCount, 1);
  assert.equal(stats.quoteCount, 1);
  assert.equal(stats.bookedToday, 1);
  assert.equal(stats.collectionToday, 1030 + 700);
  // Commission counts on the booked day only (yesterday's ₹999 out).
  assert.equal(stats.commissionToday, 320);
});

check("portal commission validation: blank=0, negative/over-cap rejected", () => {
  assert.equal(sanitizePortalCommission(""), 0);
  assert.equal(sanitizePortalCommission(undefined), 0);
  assert.equal(sanitizePortalCommission(320), 320);
  assert.equal(sanitizePortalCommission("320.555"), 320.56);
  assert.equal(sanitizePortalCommission(-1), null);
  assert.equal(sanitizePortalCommission(100001), null);
  assert.equal(sanitizePortalCommission("abc"), null);
});

check("commission never in customer total or WhatsApp quote", () => {
  const req = {
    mode: "flight", customerName: "Demo", fromPlace: "Kozhikode",
    toPlace: "Dubai", travelDate: "2027-01-10", returnDate: null,
    passengers: 1, options: { tripType: "One Way", passportReady: true },
    fare: 12000, serviceCharge: 200, portalCommission: 500,
    reference: "TD-2027-1050",
  };
  assert.equal(requestTotal(req), 12200);
  const text = whatsappQuoteText(req);
  assert.ok(text.includes("₹12,200"));
  assert.ok(!text.includes("500"));
  assert.ok(!/commission/i.test(text));
});

check("bill carries commission; edit-after-booked syncs, no double bill", () => {
  const billId = travelBillId("TD-2027-1050");
  const entries = [{
    id: "SE-1", billId, walletChg: 12000, srvChg: 200,
    totalAmount: 12200, receivedAmount: 12200, cashReceived: 12200,
    gpayAmount: 0, portalCommission: 0, billVersion: 1, billUpdatedAt: 1000,
  }, { id: "SE-2", billId: "OTHER", totalAmount: 50 }];
  const records = [{
    id: "PERF-" + billId, billId, departmentFee: 12000,
    serviceCharge: 200, totalAmount: 12200, commission: 0,
    billVersion: 1, billUpdatedAt: 1000,
  }];
  // Commission entered after booking.
  const out = applyCommissionToBillRows(entries, records, "TD-2027-1050", 500, 2000);
  assert.equal(out.found, true);
  assert.equal(out.changed, true);
  assert.equal(out.entries.length, 2);
  assert.equal(out.records.length, 1);
  assert.equal(out.entries[0].portalCommission, 500);
  assert.equal(out.records[0].commission, 500);
  // Money/customer figures untouched, same row ids, version kept.
  assert.equal(out.entries[0].id, "SE-1");
  assert.equal(out.entries[0].totalAmount, 12200);
  assert.equal(out.entries[0].cashReceived, 12200);
  assert.equal(out.entries[0].walletChg, 12000);
  assert.equal(out.entries[0].srvChg, 200);
  assert.equal(out.entries[0].billVersion, 1);
  assert.equal(out.entries[0].billUpdatedAt, 2000);
  assert.equal(out.entries[1], entries[1]);
  // Inputs not mutated.
  assert.equal(entries[0].portalCommission, 0);
  // Idempotent: saving the same commission again changes nothing.
  const again = applyCommissionToBillRows(out.entries, out.records, "TD-2027-1050", 500, 3000);
  assert.equal(again.changed, false);
  assert.equal(again.entries[0].billUpdatedAt, 2000);
  // Corrected later still syncs; unknown bill reports not found.
  const fixed = applyCommissionToBillRows(out.entries, out.records, "TD-2027-1050", 450, 4000);
  assert.equal(fixed.records[0].commission, 450);
  const missing = applyCommissionToBillRows(entries, records, "TD-2027-9999", 100, 5000);
  assert.equal(missing.found, false);
  assert.equal(missing.changed, false);
});

check("settings sanitize: defaults, clamps, sms default off", () => {
  assert.deepEqual(sanitizeTravelSettings(null), DEFAULT_TRAVEL_SETTINGS);
  const s = sanitizeTravelSettings({ busEnabled: false, busCharge: -5, flightCharge: 99999 });
  assert.equal(s.busEnabled, false);
  assert.equal(s.busCharge, 0);
  assert.equal(s.flightCharge, 10000);
  assert.equal(s.smsEnabled, false);
});

check("customer SMS message only for quote/booked/sent", () => {
  const r = { mode: "bus", fromPlace: "Malappuram", toPlace: "Bengaluru",
    travelDate: "2027-01-10", fare: 1000, serviceCharge: 30,
    reference: "TD-2027-0001", pnr: "PNR123" };
  assert.ok(travelSmsMessage({ ...r, status: "quote" }).includes("Rs 1030"));
  assert.ok(travelSmsMessage({ ...r, status: "booked" }).includes("PNR123"));
  assert.ok(travelSmsMessage({ ...r, status: "sent" }).includes("WhatsApp"));
  for (const st of ["new", "checking", "paid", "cancelled"])
    assert.equal(travelSmsMessage({ ...r, status: st }), null, st);
});

check("analyzer counting: bookings/collection/commission today+month", () => {
  const mk = (o) => ({ status: "new", fare: 0, serviceCharge: 0, portalCommission: 0,
    createdAt: "2027-01-01T04:00:00Z", paidAt: null, bookedAt: null, ...o });
  const rows = [
    mk({ status: "booked", fare: 1000, serviceCharge: 30, portalCommission: 60,
      paidAt: "2027-01-01T04:00:00Z", bookedAt: "2027-01-01T05:00:00Z" }),
    mk({ status: "sent", fare: 2000, serviceCharge: 30, portalCommission: 120,
      createdAt: "2026-12-20T04:00:00Z", paidAt: "2026-12-20T04:00:00Z", bookedAt: "2026-12-20T05:00:00Z" }),
    mk({ status: "new" }),
  ];
  const c = travelCounting(rows, "2027-01-01");
  assert.equal(c.requestsToday, 2);
  assert.equal(c.requestsMonth, 2);
  assert.equal(c.pendingNew, 1);
  assert.equal(c.bookedToday, 1);
  assert.equal(c.bookedMonth, 1);
  assert.equal(c.collectionToday, 1030);
  assert.equal(c.collectionMonth, 1030);
  assert.equal(c.commissionToday, 60);
  assert.equal(c.commissionMonth, 60);
});

console.log(`\n${passed} checks passed`);
