/* Dummy-data tests for Mascot smart comments (2026-12-31).
   Run: node scripts/test-mascot-smart-comments.mjs — fake staff/figures.
   Covers money/bonus/credit/notification math, PRIVACY (staff A never
   hears staff B's numbers; admin all-staff summary), Malayalam
   templates, timing/frequency rules, AI-phrasing number guard, and
   the settings switches (admin common + per-login own). */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  aiPhrasingAccepted,
  comparisonLine,
  eveningSmartLines,
  isEveningSmartTime,
  loginSmartLines,
  shouldAnnounceNotifications,
  smartCommentNumbers,
  yesterdayKey,
} from "../lib/mascot-smart-comments.ts";
import {
  DEFAULT_MASCOT_SETTINGS,
  effectiveMascotOptions,
  sanitizeMascotPersonalPref,
  sanitizeMascotSettings,
} from "../lib/mascot-buddy.ts";
import { aiConnectionFeatures } from "../lib/site-features.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const TODAY = "2026-12-31";

const perf = (billId, date, staffName, serviceCharge) => ({
  id: "PERF-" + billId, billId, date, staffName,
  totalServices: 1, departmentFee: 0, serviceCharge,
  cashAmount: serviceCharge, gpayUpiAmount: 0, totalAmount: serviceCharge,
});
/* Dummy: ASHA today charge 300+150=450 (bonus 22.50), credit 250+100=350.
   RAVI today charge 900 (bonus 45), credit 1000. Yesterday excluded. */
const data = {
  performanceRecords: [
    perf("B1", "31/12/2026", "DEMO ASHA", 300),
    perf("B2", "31/12/2026", "DEMO ASHA", 150),
    perf("B3", "31/12/2026", "DEMO RAVI", 900),
    perf("B4", "30/12/2026", "DEMO ASHA", 200),
    perf("B5", "30/12/2026", "DEMO RAVI", 1200),
    perf("B1", "31/12/2026", "DEMO ASHA", 300), // duplicate bill, deduped
  ],
  creditBills: [
    { id: "C1", billId: "C1", date: "31/12/2026", staffName: "DEMO ASHA", owedAmount: 250 },
    { id: "C2", billId: "C2", date: "10/12/2026", staffName: "DEMO ASHA", owedAmount: 100 },
    { id: "C3", billId: "C3", date: "31/12/2026", staffName: "DEMO RAVI", owedAmount: 1000 },
    { id: "C4", billId: "C4", date: "31/12/2026", staffName: "DEMO RAVI", owedAmount: 0 },
  ],
};
const asha = { username: "DEMO ASHA", role: "staff" };
const ravi = { username: "DEMO RAVI", role: "staff" };
const admin = { username: "DEMO ADMIN", role: "admin" };

check("money: own today service charge + 5% bonus, duplicates deduped", () => {
  const n = smartCommentNumbers(asha, data, TODAY, 0);
  assert.equal(n.todayServiceCharge, 450);
  assert.equal(n.todayBonus, 22.5);
  assert.equal(n.todayBills, 2);
  assert.equal(n.scopeAll, false);
});

check("credit: own pending total across all dates", () => {
  const n = smartCommentNumbers(asha, data, TODAY, 0);
  assert.equal(n.pendingCredit, 350);
  assert.equal(n.pendingCreditBills, 2);
});

check("privacy: staff A never hears staff B numbers", () => {
  const a = smartCommentNumbers(asha, data, TODAY, 3);
  const lines = [...loginSmartLines(a), ...eveningSmartLines(a)].join(" ");
  assert.ok(lines.includes("₹350"), lines);
  assert.ok(lines.includes("₹450"), lines);
  assert.ok(!lines.includes("1,000") && !lines.includes("₹900"), lines);
  assert.ok(!lines.includes("1,200"), "Ravi yesterday must not leak: " + lines);
  const r = smartCommentNumbers(ravi, data, TODAY, 0);
  assert.equal(r.pendingCredit, 1000);
  assert.equal(r.todayServiceCharge, 900);
  assert.equal(r.todayBonus, 45);
});

check("admin: all-staff summary", () => {
  const n = smartCommentNumbers(admin, data, TODAY, 5);
  assert.equal(n.scopeAll, true);
  assert.equal(n.pendingCredit, 1350);
  assert.equal(n.todayServiceCharge, 1350);
  assert.equal(n.todayBonus, 67.5);
  assert.ok(loginSmartLines(n)[0].includes("എല്ലാ staff-ഉം കൂടി"));
  assert.ok(eveningSmartLines(n)[0].includes("എല്ലാ staff-ഉം കൂടി"));
});

check("templates: exact Malayalam voice, credit/notification/evening", () => {
  const n = smartCommentNumbers(asha, data, TODAY, 3);
  assert.deepEqual(loginSmartLines(n), [
    "₹350 credit ബാക്കിയുണ്ട്, പൈസ വാങ്ങിയോ? 💰",
    "പുതിയ 3 notification വന്നിട്ടുണ്ട്! 🔔 Bell നോക്കൂ!",
  ]);
  assert.deepEqual(eveningSmartLines(n), [
    "ഇന്ന് നിങ്ങളുടെ service charge ₹450, bonus ₹22.50 കിട്ടും! ⭐",
    "ഇന്നലത്തേക്കാൾ ₹250 കൂടുതൽ! ഇന്നലെ ₹200, ഇന്ന് ₹450 — നല്ല work നടന്നു! 🎉",
    "₹350 credit ബാക്കിയുണ്ട്, പൈസ വാങ്ങിയോ? 💰",
  ]);
  // Nothing pending / no notifications = silence at login.
  const clean = smartCommentNumbers(
    { username: "DEMO NOBODY", role: "staff" }, data, TODAY, 0);
  assert.deepEqual(loginSmartLines(clean), []);
  assert.equal(eveningSmartLines(clean).length, 2, "evening totals + comparison still spoken");
});

check("comparison: yesterday IST key incl month/year boundaries", () => {
  assert.equal(yesterdayKey("2026-12-31"), "2026-12-30");
  assert.equal(yesterdayKey("2027-01-01"), "2026-12-31");
  assert.equal(yesterdayKey("2026-03-01"), "2026-02-28");
});

check("comparison: higher = praise with diff, lower = encouragement", () => {
  const a = smartCommentNumbers(asha, data, TODAY, 0);
  assert.equal(a.yesterdayServiceCharge, 200);
  assert.equal(a.serviceChargeDiff, 250);
  assert.equal(
    comparisonLine(a),
    "ഇന്നലത്തേക്കാൾ ₹250 കൂടുതൽ! ഇന്നലെ ₹200, ഇന്ന് ₹450 — നല്ല work നടന്നു! 🎉",
  );
  const r = smartCommentNumbers(ravi, data, TODAY, 0);
  assert.equal(r.yesterdayServiceCharge, 1200);
  assert.equal(r.serviceChargeDiff, -300);
  assert.equal(
    comparisonLine(r),
    "ഇന്നലെ ₹1,200 ഉണ്ടായിരുന്നു, ഇന്ന് ₹900 — സാരമില്ല, നാളെ നന്നായി നടക്കും! 💪",
  );
});

check("comparison: admin all-staff totals compare", () => {
  const n = smartCommentNumbers(admin, data, TODAY, 0);
  assert.equal(n.yesterdayServiceCharge, 1400);
  assert.equal(n.todayServiceCharge, 1350);
  assert.equal(n.serviceChargeDiff, -50);
  assert.ok(eveningSmartLines(n)[1].includes("ഇന്നലെ ₹1,400"));
  assert.ok(eveningSmartLines(n)[1].includes("ഇന്ന് ₹1,350"));
});

check("comparison: equal / zero days handled kindly", () => {
  const mk = (records) =>
    smartCommentNumbers(asha, { performanceRecords: records, creditBills: [] }, TODAY, 0);
  const equal = mk([
    perf("E1", "31/12/2026", "DEMO ASHA", 300),
    perf("E2", "30/12/2026", "DEMO ASHA", 300),
  ]);
  assert.equal(comparisonLine(equal),
    "ഇന്നലെ ₹300, ഇന്ന് ₹300 തന്നെ — സ്ഥിരത നല്ലതാണ്! 👍");
  const freshStart = mk([perf("E3", "31/12/2026", "DEMO ASHA", 300)]);
  assert.equal(comparisonLine(freshStart),
    "ഇന്നലെ service charge ഒന്നും ഇല്ലായിരുന്നു, ഇന്ന് ₹300 — നല്ല തുടക്കം! 🎉");
  const zeroToday = mk([perf("E4", "30/12/2026", "DEMO ASHA", 300)]);
  assert.equal(comparisonLine(zeroToday),
    "ഇന്നലെ ₹300 ഉണ്ടായിരുന്നു, ഇന്ന് ₹0 — സാരമില്ല, നാളെ നന്നായി നടക്കും! 💪");
  const bothZero = mk([]);
  assert.equal(comparisonLine(bothZero),
    "ഇന്നലെയും ഇന്നും service charge ഇല്ല — സാരമില്ല, നാളെ നന്നായി നടക്കും! 💪");
});

check("comparison: AI guard keeps diff/yesterday/today numbers exact", () => {
  const t = comparisonLine(smartCommentNumbers(asha, data, TODAY, 0));
  assert.equal(aiPhrasingAccepted(t,
    "ഇന്നലെ ₹200, ഇന്ന് ₹450 — ₹250 കൂടുതൽ, നല്ല work നടന്നു! 🎉"), true);
  assert.equal(aiPhrasingAccepted(t,
    "ഇന്നലെ ₹200, ഇന്ന് ₹450 — ₹251 കൂടുതൽ! 🎉"), false, "diff changed");
  assert.equal(aiPhrasingAccepted(t,
    "ഇന്ന് ₹450 — ഇന്നലത്തേക്കാൾ കൂടുതൽ! 🎉"), false, "numbers dropped");
});

check("notification rule: only on count increase", () => {
  assert.equal(shouldAnnounceNotifications(null, 5), false, "first sight = login line covers it");
  assert.equal(shouldAnnounceNotifications(2, 5), true);
  assert.equal(shouldAnnounceNotifications(5, 5), false);
  assert.equal(shouldAnnounceNotifications(5, 2), false);
  assert.equal(shouldAnnounceNotifications(0, 1), true);
});

check("evening window: 17:00–20:00 IST", () => {
  assert.equal(isEveningSmartTime(16 * 60 + 30), false, "tea time is its own reminder");
  assert.equal(isEveningSmartTime(17 * 60), true);
  assert.equal(isEveningSmartTime(19 * 60 + 59), true);
  assert.equal(isEveningSmartTime(20 * 60), false);
  assert.equal(isEveningSmartTime(10 * 60), false);
});

check("AI guard: numbers preserved exactly or template wins", () => {
  const t = "₹350 credit ബാക്കിയുണ്ട്, പൈസ വാങ്ങിയോ? 💰";
  assert.equal(aiPhrasingAccepted(t, "അയ്യോ, ₹350 credit ബാക്കിയുണ്ട്! പൈസ വാങ്ങിയോ? 💰"), true);
  assert.equal(aiPhrasingAccepted(t, "₹351 credit ബാക്കിയുണ്ട്, പൈസ വാങ്ങിയോ?"), false, "changed");
  assert.equal(aiPhrasingAccepted(t, "credit ബാക്കിയുണ്ട്, പൈസ വാങ്ങിയോ?"), false, "dropped");
  assert.equal(aiPhrasingAccepted(t, "₹350 credit, 2 bill ബാക്കിയുണ്ട്!"), false, "added");
  assert.equal(aiPhrasingAccepted(t, ""), false);
  assert.equal(aiPhrasingAccepted(t, "₹350\ncredit ബാക്കിയുണ്ട്"), false, "multi-line");
  const e = "ഇന്ന് നിങ്ങളുടെ service charge ₹450, bonus ₹22.50 കിട്ടും! ⭐";
  assert.equal(aiPhrasingAccepted(e, "ഇന്ന് service charge ₹450! bonus ₹22.50 കിട്ടും ⭐"), true);
  assert.equal(aiPhrasingAccepted(e, "ഇന്ന് service charge ₹450! bonus ₹23 കിട്ടും ⭐"), false);
});

check("settings switches: admin common + per-login own", () => {
  assert.equal(DEFAULT_MASCOT_SETTINGS.smartComments, true);
  assert.equal(sanitizeMascotSettings({}).smartComments, true);
  assert.equal(sanitizeMascotSettings({ smartComments: false }).smartComments, false);
  assert.deepEqual(sanitizeMascotPersonalPref({ smartComments: false }), { smartComments: false });
  const s = DEFAULT_MASCOT_SETTINGS;
  assert.equal(effectiveMascotOptions(s, null).smartComments, true);
  assert.equal(effectiveMascotOptions(s, { smartComments: false }).smartComments, false, "own OFF");
  assert.equal(
    effectiveMascotOptions({ ...s, smartComments: false }, { smartComments: true }).smartComments,
    false, "admin common OFF wins");
});

check("Connections: Mascot in per-tool AI list (future-proof registry)", () => {
  const tool = aiConnectionFeatures().find((t) => t.toolId === "mascot-buddy");
  assert.ok(tool, "mascot-buddy AI tool registered");
  assert.equal(tool.kind, "text");
  assert.ok(tool.label.includes("Mascot"));
});

check("wiring: staff-only API + component, never customer", () => {
  const route = readFileSync("app/api/mascot-smart-comments/route.ts", "utf8");
  assert.ok(route.includes("getResumeSession"), "staff session required");
  assert.ok(route.includes("loadReportContext"), "chatbot report engine data");
  assert.ok(route.includes('generateTextAi(\n      "mascot-buddy"'), "per-tool AI");
  assert.ok(route.includes("aiPhrasingAccepted"), "number guard before speaking AI");
  const buddy = readFileSync("app/components/mascot/MascotBuddy.tsx", "utf8");
  assert.ok(buddy.includes('modeRef.current !== "staff"'), "component staff gate");
  assert.ok(buddy.includes("mascot-smart-login-"), "login once per session");
  assert.ok(buddy.includes("mascot-smart-evening-"), "evening once per day");
  assert.ok(buddy.includes("shouldAnnounceNotifications"), "notification on increase");
});

console.log(`\n${passed} checks passed`);
