/* Dummy-data tests: homepage Gold/Currency/Weather + PIN autofill.
   Run: node scripts/test-homepage-rates.mjs (mocked payloads only). */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  freshGold, parseAkgsmaRate, parseFrankfurter, parseOpenMeteo,
  sanitizeRatesSettings, weatherConditionMl,
} from "../lib/homepage-rates-core.ts";
import { autoFillValue, isValidPin, parsePinResult, pinAddressLine } from "../lib/pincode-core.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

const fx = [
  { date: "2026-12-31", base: "INR", quote: "SAR", rate: 0.04 },
  { date: "2026-12-31", base: "INR", quote: "AED", rate: 0.039269 },
  { date: "2026-12-31", base: "INR", quote: "KWD", rate: 0.0033312 },
  { date: "2026-12-31", base: "INR", quote: "QAR", rate: 0.038921 },
  { date: "2026-12-31", base: "INR", quote: "OMR", rate: 0.0041113 },
  { date: "2026-12-31", base: "INR", quote: "USD", rate: 0.010693 },
];

check("Frankfurter v2 parse inverts to ₹ per unit, Gulf order kept", () => {
  const c = parseFrankfurter(fx);
  assert.equal(c.date, "2026-12-31");
  assert.deepEqual(c.rates.map((r) => r.code), ["SAR", "AED", "KWD", "QAR", "OMR", "USD"]);
  assert.equal(c.rates[0].inr, 25);
  assert.equal(parseFrankfurter(null), null);
  assert.equal(parseFrankfurter([{ quote: "XXX", rate: 0 }]), null);
});

check("AKGSMA Kerala board rate parse: date, gram, pavan", () => {
  const html = `<h3>Today's Rate (31/12/2026)</h3><ul>
    <li><b>22K916 (1gm) - ₹ 11550</b></li>
    <li><b>18K750 (1gm) - ₹ 9450</b></li>
    <li><b>Silver (1gm) - ₹ 160</b></li></ul>`;
  const g = parseAkgsmaRate(html);
  assert.equal(g.perGram22k, 11550);
  assert.equal(g.perPavan22k, 92400);
  assert.equal(g.date, "2026-12-31");
  assert.equal(g.kind, "board");
  assert.equal(parseAkgsmaRate("<html>no rate</html>"), null);
  assert.equal(parseAkgsmaRate(null), null);
  assert.equal(parseAkgsmaRate("Today's Rate (31/12/2026) 22K916 (1gm) - ₹ 999"), null, "sanity floor");
});

check("gold shown today/yesterday only; stale hides chip, no estimate", () => {
  const g = parseAkgsmaRate("Today's Rate (31/12/2026) 22K916 (1gm) - ₹ 11,550");
  assert.equal(freshGold(g, "2026-12-31").perGram22k, 11550);
  assert.equal(freshGold(g, "2027-01-01").perGram22k, 11550, "morning before new board rate");
  assert.equal(freshGold(g, "2027-01-02"), null, "stale >1 day hidden");
  assert.equal(freshGold(g, "2026-12-30"), null, "future date rejected");
  assert.equal(freshGold(null, "2026-12-31"), null);
});

check("settings sanitize: on/off only, manual gold fields dropped", () => {
  assert.equal(sanitizeRatesSettings(null).enabled, true);
  assert.equal(sanitizeRatesSettings({ enabled: false }).enabled, false);
  assert.deepEqual(sanitizeRatesSettings({ manualGoldPerGram: 11550 }), { enabled: true });
});

check("Open-Meteo parse + Malayalam condition; failure payload -> null", () => {
  const w = parseOpenMeteo({
    current: { temperature_2m: 31.24, weather_code: 61, time: "2026-12-31T10:00" },
    daily: { precipitation_probability_max: [80] },
  });
  assert.equal(w.tempC, 31.2);
  assert.equal(w.conditionMl, "മഴ");
  assert.equal(w.rainChance, 80);
  assert.equal(parseOpenMeteo({ error: true, reason: "limit" }), null);
  assert.equal(weatherConditionMl(0), "തെളിഞ്ഞ ആകാശം");
  assert.equal(weatherConditionMl(999), "കാലാവസ്ഥ");
});

check("PIN parse (proxy + raw), validity, address line", () => {
  const r = parsePinResult({
    postOffices: [{ name: "Valakkulam", district: "Malappuram", state: "Kerala" }],
    district: "Malappuram", state: "Kerala", source: "India Post",
  });
  assert.equal(pinAddressLine("676508", r), "Valakkulam, Malappuram, Kerala – 676508");
  const raw = parsePinResult([{ PostOffice: [{ Name: "Tirur", District: "Malappuram", State: "Kerala" }] }]);
  assert.equal(raw.postOffices[0].name, "Tirur");
  assert.equal(parsePinResult([{ PostOffice: null }]), null);
  assert.equal(isValidPin("676508"), true);
  assert.equal(isValidPin("076508"), false);
  assert.equal(isValidPin("67650"), false);
});

check("autofill never overwrites manual typing", () => {
  assert.equal(autoFillValue("", "", "Malappuram"), "Malappuram");
  assert.equal(autoFillValue("Malappuram", "Malappuram", "Kozhikode"), "Kozhikode");
  assert.equal(autoFillValue("My Town", "Malappuram", "Kozhikode"), "My Town");
  assert.equal(autoFillValue("My Town", "", ""), "My Town");
});

check("wiring: compact homepage strip, PIN only in explicit-PIN tool", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.ok(page.includes("<HomeRates />"));
  // Irfan 2026-12-31: no PIN facility on the customer homepage or in
  // Customer Forms — only where a tool explicitly asks for a pincode.
  assert.ok(!page.includes("PincodeHelper"), "homepage booking must not show PIN helper");
  assert.ok(!page.includes("pincode-core"), "homepage must not import PIN lookup");
  const registry = readFileSync(new URL("../lib/site-features.ts", import.meta.url), "utf8");
  assert.ok(registry.includes('permissionName: "Homepage Rates"'));
  assert.ok(registry.includes("/dashboard/settings/homepage-rates"));
  const forms = readFileSync(new URL("../app/customer-forms/[form]/page.tsx", import.meta.url), "utf8");
  assert.ok(!forms.includes("PincodeHelper"), "customer forms must not show PIN helper");
  assert.ok(!forms.includes("pincode-core"), "customer forms must not import PIN lookup");
  const aadhaar = readFileSync(new URL("../app/dashboard/tools/AadhaarEnrollmentTool.tsx", import.meta.url), "utf8");
  assert.ok(aadhaar.includes("lookupPincode"), "Aadhaar explicit PIN field keeps autofill");
  assert.ok(!aadhaar.includes("api.postalpincode.in/pincode/"), "browser must use proxy only");
});

check("compact strip: slim chips, no big cards/heading", () => {
  const tsx = readFileSync(new URL("../app/components/HomeRates.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/components/HomeRates.module.css", import.meta.url), "utf8");
  assert.ok(tsx.includes("styles.strip") && tsx.includes("styles.chip"));
  assert.ok(!tsx.includes("styles.card") && !tsx.includes("styles.grid") && !tsx.includes("<h2>"), "no big cards or section heading");
  assert.ok(css.includes("overflow-x:auto"), "chips scroll sideways on small screens");
  assert.ok(!/padding:(2[0-9]|3[0-9])px/.test(css), "section padding stays slim");
  // all values still present
  for (const needle of ["perGram22k", "perPavan22k", "ബോർഡ് നിരക്ക്", "AKGSMA", "currency.rates.map", "tempC", "conditionMl", "rainChance"]) {
    assert.ok(tsx.includes(needle), `strip keeps ${needle}`);
  }
  assert.ok(!tsx.includes("ഏകദേശം"), "no estimate label — Kerala board rate only");
});

console.log(`\n${passed} checks passed`);
