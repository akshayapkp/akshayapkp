/* Dummy-data logic tests for Free-API features (2027-01-01).
   Run: node scripts/test-free-api.mjs */
import assert from "node:assert";
import {
  DEFAULT_FREE_API_SETTINGS, FRESHNESS, countdownLabelMl, daysUntilIst,
  isFresh, isValidIfsc, isValidPnr, isValidTrainNo, lookupRto,
  parsePscGazettes, radarDeadlines, sanitizeEntries, sanitizeFreeApiSettings,
  upcomingDeadlines, weatherWarningMl,
} from "../lib/free-api-core.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
// Fixed "now": 2027-01-01 12:00 IST.
const NOW = new Date("2027-01-01T06:30:00Z");

check("lottery default OFF, others ON", () => {
  assert.equal(DEFAULT_FREE_API_SETTINGS.lottery, false);
  for (const [k, v] of Object.entries(DEFAULT_FREE_API_SETTINGS)) {
    if (k !== "lottery") assert.equal(v, true, k);
  }
  assert.equal(sanitizeFreeApiSettings(null).lottery, false);
  assert.equal(sanitizeFreeApiSettings({ lottery: true }).lottery, true);
  assert.equal(sanitizeFreeApiSettings({ psc: "yes" }).psc, true); // non-boolean ignored
  assert.equal(sanitizeFreeApiSettings({ psc: false }).psc, false);
});

check("IST countdown math", () => {
  assert.equal(daysUntilIst("2027-01-01", NOW), 0);
  assert.equal(daysUntilIst("2027-01-08", NOW), 7);
  assert.equal(daysUntilIst("2026-12-31", NOW), -1);
  // 23:30 IST still same IST day even though UTC date differs next morning
  assert.equal(daysUntilIst("2027-01-02", new Date("2027-01-01T18:00:00Z")), 1);
  assert.equal(countdownLabelMl(0), "ഇന്ന് അവസാന ദിവസം!");
  assert.equal(countdownLabelMl(1), "നാളെ അവസാനം");
  assert.equal(countdownLabelMl(5), "5 ദിവസം ബാക്കി");
});

check("stale-hide freshness", () => {
  assert.equal(isFresh("2027-01-01T05:00:00Z", FRESHNESS.weatherMs, NOW), true);
  assert.equal(isFresh("2026-12-31T00:00:00Z", FRESHNESS.weatherMs, NOW), false);
  assert.equal(isFresh(null, FRESHNESS.fuelMs, NOW), false);
  assert.equal(isFresh("not-a-date", FRESHNESS.fuelMs, NOW), false);
  // fuel entered 3 days ago hides (48h window)
  assert.equal(isFresh("2026-12-29T00:00:00+05:30", FRESHNESS.fuelMs, NOW), false);
  assert.equal(isFresh("2027-01-01T00:00:00+05:30", FRESHNESS.fuelMs, NOW), true);
});

check("deadlines upcoming + radar 7-day window", () => {
  const entries = sanitizeEntries({ deadlines: [
    { id: "a", title: "Past", category: "PSC", lastDate: "2026-12-30" },
    { id: "b", title: "Today", category: "പരീക്ഷ", lastDate: "2027-01-01" },
    { id: "c", title: "In7", category: "ജോലി", lastDate: "2027-01-08" },
    { id: "d", title: "In8", category: "ജോലി", lastDate: "2027-01-09" },
    { id: "e", title: "", category: "PSC", lastDate: "2027-01-05" },
    { id: "f", title: "Bad date", category: "PSC", lastDate: "05-01-2027" },
  ]}).deadlines;
  assert.deepEqual(upcomingDeadlines(entries, NOW).map((d) => d.id), ["b", "c", "d"]);
  assert.deepEqual(radarDeadlines(entries, NOW).map((d) => d.id), ["b", "c"]);
});

check("entries sanitisation", () => {
  const e = sanitizeEntries({
    fuel: { petrol: "108.42", diesel: -5, lpg: 912, place: "  മലപ്പുറം ", date: "2027-01-01" },
    lottery: { drawName: "Pournami", date: "2027-01-01", firstPrizeNumber: "pw 305120" },
    uidaiAlerts: [{ title: "SOP", date: "2026-09-18", link: "javascript:alert(1)" }],
    deadlines: [{ title: "X", category: "HACK", lastDate: "2027-02-01", link: "http://insecure.example" }],
  });
  assert.equal(e.fuel.petrol, 108.42);
  assert.equal(e.fuel.diesel, null);
  assert.equal(e.lottery.firstPrizeNumber, "PW 305120");
  assert.equal(e.uidaiAlerts[0].link, undefined);
  assert.equal(e.deadlines[0].category, "മറ്റുള്ളവ");
  assert.equal(e.deadlines[0].link, undefined);
  assert.equal(sanitizeEntries({ fuel: { petrol: 100, date: "bad" } }).fuel, null);
});

check("IFSC / RTO / PNR validation", () => {
  assert.equal(isValidIfsc("SBIN0001234"), true);
  assert.equal(isValidIfsc("sbin0001234"), true);
  assert.equal(isValidIfsc("SBIN1001234"), false);
  assert.equal(isValidIfsc("SBIN123"), false);
  assert.deepEqual(lookupRto("KL-10"), { code: "KL-10", place: "Malappuram" });
  assert.deepEqual(lookupRto("kl65"), { code: "KL-65", place: "Thirurangadi" });
  assert.equal(lookupRto("KL-99"), null);
  assert.equal(lookupRto("TN-01"), null);
  assert.equal(isValidPnr("1234567890"), true);
  assert.equal(isValidPnr("12345"), false);
  assert.equal(isValidTrainNo("16347"), true);
  assert.equal(isValidTrainNo("1634"), false);
});

check("weather warning only when severe", () => {
  assert.equal(weatherWarningMl(2, [2, 3], 40), null);
  assert.equal(weatherWarningMl(95, [95], 80), "ഇടിമിന്നലോടെ മഴ");
  assert.equal(weatherWarningMl(61, [65], 70), "കനത്ത മഴ");
  assert.ok(weatherWarningMl(61, [61], 95));
  assert.equal(weatherWarningMl(null, [], null), null);
});

check("PSC gazette parsing", () => {
  const html = `
    <a href="/extra-ordinary-gazette-date-30122026">EXTRA ORDINARY GAZETTE DATE 30/12/2026</a>
    <a href="/extra-ordinary-gazette-date-16122026">EXTRA ORDINARY GAZETTE DATE 16/12/2026</a>
    <a href="/about">About PSC</a>`;
  const g = parsePscGazettes(html);
  assert.equal(g.length, 2);
  assert.equal(g[0].date, "2026-12-30");
  assert.equal(g[0].url, "https://www.keralapsc.gov.in/extra-ordinary-gazette-date-30122026");
  assert.deepEqual(parsePscGazettes("<p>nothing</p>"), []);
});

console.log(`\n${passed} checks passed`);
