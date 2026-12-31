/* Dummy-data tests: homepage Gold/Currency/Weather + PIN autofill.
   Run: node scripts/test-homepage-rates.mjs (mocked payloads only). */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  goldEstimate, parseFrankfurter, parseGoldSpotUsdOz, parseOpenMeteo,
  resolveGold, sanitizeRatesSettings, usdInrFromFrankfurter, weatherConditionMl,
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
  assert.ok(Math.abs(usdInrFromFrankfurter(fx) - 93.52) < 0.05);
  assert.equal(parseFrankfurter(null), null);
  assert.equal(parseFrankfurter([{ quote: "XXX", rate: 0 }]), null);
});

check("gold estimate math oz->gram->pavan with 22K factor", () => {
  // $3110.34768/oz = $100/g 24K; USD/INR 90 -> ₹9000/g 24K -> ₹8250/g 22K.
  const g = goldEstimate(3110.34768, 90, "2026-12-31");
  assert.equal(g.perGram22k, 8250);
  assert.equal(g.perPavan22k, 66000);
  assert.equal(g.kind, "estimate");
  assert.equal(goldEstimate(0, 90, ""), null);
  assert.equal(parseGoldSpotUsdOz({ spot_usd_oz: 3569.37 }), 3569.37);
  assert.equal(parseGoldSpotUsdOz({}), 0);
});

check("manual Kerala board rate overrides estimate; one field derives other", () => {
  const est = goldEstimate(3110.34768, 90, "2026-12-31");
  const board = resolveGold(sanitizeRatesSettings({ manualGoldPerPavan: 90000, manualGoldDate: "2026-12-31" }), est, "2026-12-31");
  assert.equal(board.kind, "board");
  assert.equal(board.perPavan22k, 90000);
  assert.equal(board.perGram22k, 11250);
  assert.equal(resolveGold(sanitizeRatesSettings({}), est, "2026-12-31").kind, "estimate");
  assert.equal(resolveGold(sanitizeRatesSettings({ manualGoldPerGram: -5 }), null, "2026-12-31"), null);
});

check("board rate auto-expires next day; automatic estimate returns", () => {
  const est = goldEstimate(3110.34768, 90, "2027-01-01");
  const stale = sanitizeRatesSettings({ manualGoldPerPavan: 90000, manualGoldDate: "2026-12-31" });
  assert.equal(resolveGold(stale, est, "2027-01-01").kind, "estimate");
  const undated = sanitizeRatesSettings({ manualGoldPerPavan: 90000 });
  assert.equal(resolveGold(undated, est, "2027-01-01").kind, "estimate");
});

check("settings sanitize: enabled default on, bad values dropped", () => {
  assert.equal(sanitizeRatesSettings(null).enabled, true);
  assert.equal(sanitizeRatesSettings({ enabled: false }).enabled, false);
  assert.equal(sanitizeRatesSettings({ manualGoldDate: "31-12-2026" }).manualGoldDate, "");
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
  for (const needle of ["perGram22k", "perPavan22k", "ഏകദേശം", "ബോർഡ് നിരക്ക്", "currency.rates.map", "tempC", "conditionMl", "rainChance"]) {
    assert.ok(tsx.includes(needle), `strip keeps ${needle}`);
  }
});

console.log(`\n${passed} checks passed`);
