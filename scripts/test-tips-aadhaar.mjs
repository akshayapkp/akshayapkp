/* Dummy-data logic tests for Tips & Tricks + Aadhaar Desk.
   Run: node scripts/test-tips-aadhaar.mjs */
import assert from "node:assert";
import {
  SEED_SOP_ENTRIES,
  SEED_TIPS,
  checklistProgress,
  containsAadhaarNumber,
  decideTip,
  deskDataFromPayload,
  emptyChecklist,
  newWatcherTitles,
  rejectionGuidance,
  sanitizeChecklist,
  searchTips,
  validateTipFields,
  visibleTips,
} from "../lib/tips-aadhaar-core.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

// (a) Seeded tips cover the demo examples, all with steps + don'ts.
check("seed tips complete", () => {
  assert.equal(SEED_TIPS.length, 14);
  for (const tip of SEED_TIPS) {
    assert.ok(tip.title && tip.what && tip.steps.length >= 3 && tip.dont.length >= 1, tip.id);
  }
  const cats = new Set(SEED_TIPS.map((t) => t.cat));
  for (const cat of ["Computer / Windows", "Printer", "Internet & Website", "Scanner / Camera / Biometric", "Aadhaar UCL"])
    assert.ok(cats.has(cat), cat);
});

// (b) Search matching: exact error codes and plain problems.
check("search finds the right tip", () => {
  assert.equal(searchTips("0x0000011b", SEED_TIPS)[0].id, "p11b");
  assert.equal(searchTips("ERR_CONNECTION_TIMED_OUT", SEED_TIPS)[0].id, "timeout");
  assert.equal(searchTips("printer offline", SEED_TIPS)[0].id, "poffline");
  assert.equal(searchTips("blue screen", SEED_TIPS)[0].id, "bsod");
  assert.equal(searchTips("UCL sync failed", SEED_TIPS)[0].id, "uclsync");
  assert.equal(searchTips("RD service not running", SEED_TIPS)[0].id, "rd");
  assert.equal(searchTips("zzzz nothing", SEED_TIPS).length, 0);
  assert.equal(searchTips("", SEED_TIPS).length, 0);
});

// (c) Aadhaar-number block (plain, spaced, dashed) — error codes pass.
check("aadhaar number blocked, error codes allowed", () => {
  assert.equal(containsAadhaarNumber("123456789012"), true);
  assert.equal(containsAadhaarNumber("my number 1234 5678 9012 please"), true);
  assert.equal(containsAadhaarNumber("1234-5678-9012"), true);
  assert.equal(containsAadhaarNumber("0x0000011b"), false);
  assert.equal(containsAadhaarNumber("printer offline 0x709"), false);
  assert.equal(containsAadhaarNumber("ERR_CONNECTION_TIMED_OUT"), false);
});

// (d) Tip submission validation + approval flow.
check("tip validation and admin approval flow", () => {
  const bad = validateTipFields({ title: "", cat: "Printer", what: "x", steps: "y" });
  assert.equal(bad.ok, false);
  const withAadhaar = validateTipFields({
    title: "Test", cat: "Printer", what: "number 123456789012", steps: "step",
  });
  assert.equal(withAadhaar.ok, false);
  const good = validateTipFields({
    title: "Paper pickup", cat: "Printer", what: "Paper എടുക്കുന്നില്ല",
    steps: "Tray check ചെയ്യൂ\nRoller clean ചെയ്യൂ", keys: ["paper pickup"],
  });
  assert.equal(good.ok, true);
  assert.equal(good.tip.steps.length, 2);

  const pending = {
    ...good.tip, id: "tip-1", status: "pending",
    submittedBy: "staff1", submittedAt: "2027-01-01T00:00:00Z", decidedBy: "", decidedAt: "",
  };
  // Non-admin cannot decide; admin can; decided tip cannot re-decide.
  assert.equal(decideTip(pending, "approved", "staff1", false, "t"), null);
  const approved = decideTip(pending, "approved", "admin", true, "2027-01-01T01:00:00Z");
  assert.equal(approved.status, "approved");
  assert.equal(approved.decidedBy, "admin");
  assert.equal(decideTip(approved, "rejected", "admin", true, "t"), null);

  const data = { staffTips: [pending, approved], sopEntries: [], watcher: { lastCheckedAt: "", seenTitles: [], pendingAlerts: [] } };
  // Other staff see approved only; submitter + admin also see pending.
  assert.equal(visibleTips(data, "staff2", false).length, 1);
  assert.equal(visibleTips(data, "staff1", false).length, 2);
  assert.equal(visibleTips(data, "boss", true).length, 2);
});

// (e) SOP seed entries: latest name SOP + DoB corrigendum, sourced.
check("sop seed entries", () => {
  const titles = SEED_SOP_ENTRIES.map((s) => s.title).join(" | ");
  assert.ok(titles.includes("18-09-2026"));
  assert.ok(titles.includes("28-09-2026"));
  assert.ok(titles.includes("31-12-2026"));
  assert.ok(titles.includes("MBU-1"));
  for (const sop of SEED_SOP_ENTRIES) {
    assert.ok(sop.source.includes("UIDAI"), sop.id);
    assert.ok(sop.link.startsWith("https://uidai.gov.in/"), sop.id);
    assert.match(sop.date, /^\d{4}-\d{2}-\d{2}$/);
  }
});

// (f) Payload sanitize: seeds until first save, then admin edits final.
check("desk payload sanitize", () => {
  const fresh = deskDataFromPayload(null);
  assert.equal(fresh.sopEntries.length, SEED_SOP_ENTRIES.length);
  const saved = deskDataFromPayload({
    staffTips: [{ junk: true }],
    sopEntries: [{ id: "x", title: "Only SOP", date: "bad", link: "javascript:alert(1)" }],
    watcher: { seenTitles: ["A"], pendingAlerts: [{ title: "New SOP title here", link: "http://evil" }] },
  });
  assert.equal(saved.staffTips.length, 0);
  assert.equal(saved.sopEntries.length, 1);
  assert.equal(saved.sopEntries[0].date, "");
  assert.equal(saved.sopEntries[0].link, "");
  assert.equal(saved.watcher.pendingAlerts[0].link, "");
});

// (g) Checklist state: same-day kept, next-day reset, SOP read carries.
check("checklist daily state", () => {
  const state = emptyChecklist("2027-01-01");
  state.morning[0] = true;
  state.morning[1] = true;
  state.sopRead = ["sop-name-20260918"];
  assert.deepEqual(checklistProgress(state), { done: 2, total: 8 });
  const sameDay = sanitizeChecklist(state, "2027-01-01");
  assert.equal(sameDay.morning.filter(Boolean).length, 2);
  const nextDay = sanitizeChecklist(state, "2027-01-02");
  assert.equal(nextDay.morning.filter(Boolean).length, 0);
  assert.deepEqual(nextDay.sopRead, ["sop-name-20260918"]);
  assert.equal(sanitizeChecklist(null, "2027-01-02").presubmit.length, 6);
});

// (h) Watcher diff: first run is baseline only, then new titles alert.
check("watcher title diff", () => {
  assert.deepEqual(newWatcherTitles([], ["Brand New SOP Circular Title"]), []);
  assert.deepEqual(
    newWatcherTitles(["Old Circular Title Here"], ["Old Circular Title Here", "Brand New SOP Circular Title"]),
    ["Brand New SOP Circular Title"],
  );
  assert.deepEqual(newWatcherTitles(["A title"], ["short"]), []);
});

// (i) Rejection guidance by code/keyword.
check("rejection guidance", () => {
  assert.ok(rejectionGuidance("DOE-2 rejected").includes("Document"));
  assert.ok(rejectionGuidance("biometric mismatch").includes("Biometric"));
  assert.ok(rejectionGuidance("TR error").includes("transliteration"));
  assert.ok(rejectionGuidance("POP failed").includes("Photo"));
  assert.ok(rejectionGuidance("something else").includes("1947"));
});

console.log(`\n${passed} checks passed`);
