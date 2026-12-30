/* Dummy-data tests for Staff AI Chatbot report control (2026-12-30).
   Run: node scripts/test-chatbot-reports.mjs — fake staff/figures only.
   Covers intent parsing (Malayalam/Roman/English), aggregation math
   against fixtures, PERMISSION SCOPING (staff own-data only, admin
   all, accounting credit grant), and the AI-rephrase number guard
   (Gemini-down path = deterministic template). */
import assert from "node:assert";
import {
  buildReportReply,
  numbersPreserved,
  parseReportQuestion,
} from "../lib/staff-assistant/report.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const TODAY = "2026-12-30"; // Wednesday

/* Fixture: two staff, today + yesterday + last month. */
const perf = (billId, date, staffName, serviceCharge, cash, upi, total, services = 1) => ({
  id: "PERF-" + billId, billId, date, staffName,
  totalServices: services, departmentFee: 0, serviceCharge,
  cashAmount: cash, gpayUpiAmount: upi, totalAmount: total,
});
const entry = (billId, date, staffName, serviceName, quantity = 1, extra = {}) => ({
  id: "SE-" + billId + serviceName, billId, date, staffName, serviceName,
  quantity, totalAmount: 100, ...extra,
});
const data = {
  performanceRecords: [
    perf("B1", "30/12/2026", "DEMO ASHA", 300, 500, 200, 700, 2),
    perf("B2", "30/12/2026", "DEMO ASHA", 150, 150, 0, 150),
    perf("B3", "30/12/2026", "DEMO RAVI", 900, 1000, 0, 1000, 3),
    perf("B4", "29/12/2026", "DEMO ASHA", 200, 200, 0, 200),
    perf("B5", "15/11/2026", "DEMO ASHA", 400, 400, 0, 400),
    perf("B1", "30/12/2026", "DEMO ASHA", 300, 500, 200, 700, 2), // duplicate bill
  ],
  serviceEntries: [
    entry("B1", "30/12/2026", "DEMO ASHA", "PAN Card New", 2),
    entry("B2", "30/12/2026", "DEMO ASHA", "PVC Card", 1),
    entry("B3", "30/12/2026", "DEMO RAVI", "PAN Card New", 5),
    entry("B3", "30/12/2026", "DEMO RAVI", "Photostat", 10),
    entry("B6", "30/12/2026", "DEMO ASHA", "Photostat", 4, { petty: true, source: "Petty Service", totalAmount: 40 }),
    entry("B7", "30/12/2026", "DEMO ASHA", "Lamination", 1, { petty: true, source: "Petty Service", totalAmount: 50 }),
    entry("B4", "29/12/2026", "DEMO ASHA", "PAN Card New", 1),
  ],
  creditBills: [
    { id: "C1", billId: "C1", date: "30/12/2026", staffName: "DEMO ASHA", customerName: "Dummy One", mobileNumber: "9000000001", owedAmount: 250 },
    { id: "C2", billId: "C2", date: "10/12/2026", staffName: "DEMO ASHA", customerName: "Dummy Two", mobileNumber: "9000000002", owedAmount: 100 },
    { id: "C3", billId: "C3", date: "30/12/2026", staffName: "DEMO RAVI", customerName: "Dummy Three", mobileNumber: "9000000003", owedAmount: 1000 },
    { id: "C4", billId: "C4", date: "30/12/2026", staffName: "DEMO RAVI", customerName: "Dummy Four", mobileNumber: "9000000004", owedAmount: 0 },
  ],
  attendance: [
    { staffName: "DEMO ASHA", date: "2026-12-30", timestamp: "2026-12-30T04:42:00Z", loginTime: "10:12 AM", lateMinutes: 12 },
    { staffName: "DEMO ASHA", date: "2026-12-29", timestamp: "2026-12-29T04:25:00Z", loginTime: "09:55 AM", lateMinutes: 0 },
    { staffName: "DEMO RAVI", date: "2026-12-30", timestamp: "2026-12-30T04:20:00Z", loginTime: "09:50 AM", lateMinutes: 0 },
  ],
};
const asha = { username: "DEMO ASHA", role: "staff", canViewAllCredits: false };
const ravi = { username: "DEMO RAVI", role: "staff", canViewAllCredits: false };
const admin = { username: "Admin User", role: "admin", canViewAllCredits: true };
const acctNoGrant = { username: "DEMO ASHA", role: "accountant", canViewAllCredits: false };
const acctGrant = { username: "DEMO ASHA", role: "accountant", canViewAllCredits: true };

const ask = (actor, q) => {
  const parsed = parseReportQuestion(q, TODAY);
  assert.ok(parsed, `expected report intent for: ${q}`);
  return buildReportReply(actor, parsed, q, data);
};

/* ---- intent parsing ---- */
check("Malayalam credit intent", () => {
  assert.equal(parseReportQuestion("ഇന്ന് credit balance എത്രയുണ്ട്?", TODAY).intent, "credit");
});
check("Roman service charge + today", () => {
  const p = parseReportQuestion("innu service charge ethra vannu?", TODAY);
  assert.equal(p.intent, "serviceCharge");
  assert.equal(p.lang, "roman");
  assert.equal(p.period.from, TODAY);
});
check("English PAN count", () => {
  const p = parseReportQuestion("how many PAN cards did we do today?", TODAY);
  assert.equal(p.intent, "serviceCount");
  assert.equal(p.serviceQuery, "pan");
});
check("Malayalam PVC count", () => {
  const p = parseReportQuestion("ഇന്ന് എത്ര PVC card ചെയ്തു?", TODAY);
  assert.equal(p.intent, "serviceCount");
  assert.equal(p.serviceQuery, "pvc");
});
check("catalogue questions are NOT hijacked", () => {
  assert.equal(parseReportQuestion("PAN card fee എത്ര?", TODAY), null);
  assert.equal(parseReportQuestion("Ration card പുതുക്കാൻ documents എന്തൊക്കെ?", TODAY), null);
  assert.equal(parseReportQuestion("Income certificate എങ്ങനെ എടുക്കാം?", TODAY), null);
});
check("periods: yesterday / this month / last month / specific date", () => {
  assert.equal(parseReportQuestion("innale service charge ethra?", TODAY).period.from, "2026-12-29");
  const m = parseReportQuestion("ഈ മാസം service charge എത്ര?", TODAY).period;
  assert.deepEqual([m.from, m.to], ["2026-12-01", TODAY]);
  const lm = parseReportQuestion("kazhinja masam service charge ethra?", TODAY).period;
  assert.deepEqual([lm.from, lm.to], ["2026-11-01", "2026-11-30"]);
  assert.equal(parseReportQuestion("15/11/2026 service charge ethra?", TODAY).period.from, "2026-11-15");
});

/* ---- aggregation + scoping ---- */
check("staff sees ONLY own service charge (duplicate bill deduped)", () => {
  const r = ask(asha, "ഇന്നത്തെ service charge എത്ര?");
  assert.match(r.text, /₹450/); // 300+150, duplicate B1 counted once
  assert.doesNotMatch(r.text, /900|1,350/);
});
check("admin sees centre total + per-staff breakdown", () => {
  const r = ask(admin, "ഇന്നത്തെ service charge എത്ര?");
  assert.match(r.text, /₹1,350/);
  assert.match(r.text, /DEMO ASHA: ₹450/);
  assert.match(r.text, /DEMO RAVI: ₹900/);
});
check("admin can ask one named staff", () => {
  const r = ask(admin, "DEMO RAVI ഇന്നത്തെ service charge എത്ര?");
  assert.match(r.text, /₹900/);
  assert.doesNotMatch(r.text, /1,350/);
});
check("staff asking another staff by name is REFUSED, no numbers leak", () => {
  const r = ask(asha, "DEMO RAVI ഇന്നത്തെ service charge എത്ര?");
  assert.equal(r.refused, true);
  assert.doesNotMatch(r.text, /₹/);
});
check("staff asking all-staff performance is REFUSED", () => {
  const r = ask(ravi, "ella staff performance report tha");
  assert.equal(r.refused, true);
});
check("own credit balance only", () => {
  const r = ask(asha, "credit balance എത്ര?");
  assert.match(r.text, /₹350/); // 250+100 outstanding
  assert.doesNotMatch(r.text, /1,000|1,350/);
});
check("admin credit total excludes settled (owed=0) bills", () => {
  const r = ask(admin, "credit balance എത്ര?");
  assert.match(r.text, /₹1,350/);
  assert.match(r.text, /DEMO RAVI: ₹1,000 \(1\)/);
});
check("accounting WITHOUT credit grant: own credit only", () => {
  const r = ask(acctNoGrant, "credit balance എത്ര?");
  assert.match(r.text, /₹350/);
  assert.doesNotMatch(r.text, /1,000/);
});
check("accounting WITH credit grant: all-staff credit, but service charge still own-only", () => {
  assert.match(ask(acctGrant, "credit balance എത്ര?").text, /₹1,350/);
  const sc = ask(acctGrant, "ഇന്നത്തെ service charge എത്ര?");
  assert.match(sc.text, /₹450/);
  assert.doesNotMatch(sc.text, /1,350/);
});
check("service count scoped: staff PAN today = own quantity", () => {
  assert.match(ask(asha, "ഇന്ന് എത്ര PAN card ചെയ്തു?").text, /PAN Card New: 2/);
  assert.match(ask(admin, "ഇന്ന് എത്ര PAN card ചെയ്തു?").text, /PAN Card New: 7/);
});
check("yesterday + last month periods aggregate correctly", () => {
  assert.match(ask(asha, "innale service charge ethra?").text, /₹200/);
  assert.match(ask(asha, "kazhinja masam service charge ethra?").text, /₹400/);
});
check("received = cash+UPI own only", () => {
  const r = ask(asha, "ഇന്ന് ആകെ കിട്ടിയത് എത്ര?");
  assert.match(r.text, /₹850/); // cash 650 + upi 200
});
check("entries count own only", () => {
  assert.match(ask(asha, "innu ethra bill cheythu?").text, /: 2 /);
});
check("petty counts own petty entries + amount", () => {
  const r = ask(asha, "ഇന്ന് petty എത്ര?");
  assert.match(r.text, /petty entry: 2/);
  assert.match(r.text, /₹90/);
});
check("top services scoped", () => {
  const r = ask(admin, "ഇന്ന് ഏറ്റവും കൂടുതൽ ചെയ്ത service ഏതാണ്?");
  assert.match(r.text, /1\. Photostat: 14/);
});
check("attendance today own late minutes", () => {
  const r = ask(asha, "ഇന്ന് ഞാൻ late ആയോ? attendance");
  assert.match(r.text, /present/);
  assert.match(r.text, /12 minute late/);
});
check("attendance month summary", () => {
  const r = ask(asha, "ഈ മാസം attendance എത്ര ദിവസം?");
  assert.match(r.text, /2 ദിവസം present/);
});
check("today summary report own figures", () => {
  const r = ask(asha, "ഇന്നത്തെ report");
  assert.match(r.text, /service charge: ₹450/);
  assert.match(r.text, /credit balance \(ബാക്കി കിട്ടാനുള്ളത്\): ₹350/);
  assert.doesNotMatch(r.text, /1,350/);
});
check("Roman reply stays Roman", () => {
  const r = ask(asha, "innu service charge ethra vannu?");
  assert.match(r.text, /innu ningalude/);
});

/* ---- AI rephrase guard (Gemini-down = template) ---- */
check("numbersPreserved accepts same numbers, rejects invented", () => {
  const t = "ഇന്ന് service charge: ₹450 (2 bill)";
  assert.equal(numbersPreserved(t, "Innu ningalude service charge ₹450 aanu, 2 bill."), true);
  assert.equal(numbersPreserved(t, "Service charge ₹500 aanu."), false);
  assert.equal(numbersPreserved(t, "Service charge ₹450, credit ₹350."), false);
});

console.log(`\n${passed} checks passed`);
