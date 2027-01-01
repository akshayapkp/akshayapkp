/* Dummy-data logic tests for Travel Desk (2027-01-01).
   Run: node scripts/test-travel-desk.mjs */
import assert from "node:assert";
import {
  DEFAULT_TRAVEL_SETTINGS,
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
  const mk = (status, paidAt, bookedAt, fare = 1000, serviceCharge = 30) =>
    ({ status, paidAt, bookedAt, fare, serviceCharge });
  const stats = travelStats([
    mk("new", null, null),
    mk("quote", null, null),
    // 2027-01-01 10:00 IST = 04:30 UTC
    mk("booked", "2027-01-01T04:30:00Z", "2027-01-01T05:00:00Z"),
    mk("sent", "2026-12-31T04:30:00Z", "2026-12-31T05:00:00Z"),
    mk("paid", "2027-01-01T06:00:00Z", null, 500, 200),
    mk("cancelled", "2027-01-01T06:00:00Z", null),
  ], TODAY);
  assert.equal(stats.newCount, 1);
  assert.equal(stats.quoteCount, 1);
  assert.equal(stats.bookedToday, 1);
  assert.equal(stats.collectionToday, 1030 + 700);
});

check("settings sanitize: defaults, clamps, sms default off", () => {
  assert.deepEqual(sanitizeTravelSettings(null), DEFAULT_TRAVEL_SETTINGS);
  const s = sanitizeTravelSettings({ busEnabled: false, busCharge: -5, flightCharge: 99999 });
  assert.equal(s.busEnabled, false);
  assert.equal(s.busCharge, 0);
  assert.equal(s.flightCharge, 10000);
  assert.equal(s.smsEnabled, false);
});

console.log(`\n${passed} checks passed`);
