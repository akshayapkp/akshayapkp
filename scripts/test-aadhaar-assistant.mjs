/* Dummy-data tests for AI Assistant Aadhaar mode + Document Checklist.
   Run: node scripts/test-aadhaar-assistant.mjs
   No customer data, no network. Verdict reuse = same engine as
   Aadhaar Name Check. */
import assert from "node:assert";
import {
  addChecklistItem,
  annexureDraftHtml,
  buildAadhaarReport,
  checklistPrintHtml,
  checklistProgress,
  checklistShareText,
  containsAadhaarNumber,
  createChecklist,
  documentSuggestions,
  findChecklistService,
  parseAadhaarNameQuery,
  removeChecklistItem,
  reportPrintHtml,
  reportShareText,
  toggleChecklistItem,
  CHECKLIST_CHIPS,
} from "../lib/staff-assistant/aadhaar-assistant.ts";
import { checkAadhaarName } from "../lib/aadhaar-name-check.ts";

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log("ok -", name);
};

check("parsing: chip template, arrow, roman, labelled", () => {
  assert.deepEqual(parseAadhaarNameQuery("Aadhaar name: RaMesh -> Ramesh"), {
    oldName: "RaMesh",
    newName: "Ramesh",
  });
  assert.deepEqual(parseAadhaarNameQuery("Suresh → Suresh Kumar"), {
    oldName: "Suresh",
    newName: "Suresh Kumar",
  });
  assert.deepEqual(
    parseAadhaarNameQuery("aadhaaril Suresh ennu Suresh Kumar aakkanam"),
    { oldName: "Suresh", newName: "Suresh Kumar" },
  );
  assert.deepEqual(
    parseAadhaarNameQuery("old: Anitha Rani, new: Anitha Shaji"),
    { oldName: "Anitha Rani", newName: "Anitha Shaji" },
  );
  assert.equal(parseAadhaarNameQuery("PAN card fee ethra?"), null);
  assert.equal(parseAadhaarNameQuery("service charge ethra"), null);
});

check("12-digit Aadhaar number blocked, phone/date not flagged", () => {
  assert.equal(containsAadhaarNumber("123456789012"), true);
  assert.equal(containsAadhaarNumber("1234 5678 9012"), true);
  assert.equal(containsAadhaarNumber("1234-5678-9012"), true);
  assert.equal(containsAadhaarNumber("9447906582"), false);
  assert.equal(containsAadhaarNumber("Aadhaar name: RaMesh -> Ramesh"), false);
  assert.equal(parseAadhaarNameQuery("1234 5678 9012 -> Ramesh"), null);
});

check("verdict reuse: same engine outcomes", () => {
  for (const [o, n] of [
    ["RaMesh", "Ramesh"],
    ["George Thomas", "Thomas George"],
    ["P K Yadav", "Praveen Kumar Yadav"],
    ["Ravi Kumar", "Arun Kumar"],
  ]) {
    const engine = checkAadhaarName(o, n);
    const report = buildAadhaarReport(o, n, { operatorError: false });
    assert.equal(report.category, engine.category, `${o}->${n} category`);
    assert.equal(report.verdict, engine.verdict, `${o}->${n} verdict`);
  }
  const cap = buildAadhaarReport("RaMesh", "Ramesh");
  assert.equal(cap.verdict, "no-document");
  assert.match(cap.headline, /Document വേണ്ട/);
  assert.match(cap.sopStrip, /UIDAI Name SOP 18 Sep 2026/);
});

check("operator error: clarify adult/minor -> Annexure B/C", () => {
  const ask = buildAadhaarReport("Suresh", "Suresh Kumar", {
    operatorError: true,
  });
  assert.equal(ask.clarify?.kind, "adult");
  const adult = buildAadhaarReport("Suresh", "Suresh Kumar", {
    operatorError: true,
    adult: true,
  });
  assert.equal(adult.annexure, "Annexure B");
  assert.equal(adult.gazetteNeeded, false);
  const minor = buildAadhaarReport("Suresh", "Suresh Kumar", {
    operatorError: true,
    adult: false,
  });
  assert.equal(minor.annexure, "Annexure C");
  assert.ok(adult.notes.some((n) => n.includes("Passport Annexure")));
});

check("gazette verdict asks operator question first", () => {
  const r = buildAadhaarReport("Ravi Kumar", "Arun Kumar");
  assert.equal(r.verdict, "major-gazette");
  assert.equal(r.clarify?.kind, "operatorError");
  const confirmed = buildAadhaarReport("Ravi Kumar", "Arun Kumar", {
    operatorError: false,
  });
  assert.equal(confirmed.clarify, null);
  assert.equal(confirmed.gazetteNeeded, true);
});

check("surname change: marriage -> Annexure D, else Gazette", () => {
  const ask = buildAadhaarReport("Anitha Rani", "Anitha Shaji");
  assert.equal(ask.clarify?.kind, "marriage");
  const married = buildAadhaarReport("Anitha Rani", "Anitha Shaji", {
    marriage: true,
  });
  assert.equal(married.annexure, "Annexure D");
  const notMarried = buildAadhaarReport("Anitha Rani", "Anitha Shaji", {
    marriage: false,
  });
  assert.equal(notMarried.gazetteNeeded, true);
  assert.equal(notMarried.annexure, null);
});

check("alias removal: Annexure E adult / F minor", () => {
  const ask = buildAadhaarReport("Ramesh urf Ramu", "Ramesh");
  assert.equal(ask.clarify?.kind, "adult");
  assert.equal(
    buildAadhaarReport("Ramesh urf Ramu", "Ramesh", { adult: true }).annexure,
    "Annexure E",
  );
  assert.equal(
    buildAadhaarReport("Ramesh urf Ramu", "Ramesh", { adult: false }).annexure,
    "Annexure F",
  );
});

const services = [
  {
    id: "svc-pan",
    name: "NEW PAN CARD",
    ml: "പുതിയ PAN കാർഡ്",
    docs: [
      { en: "AADHAAR CARD", ml: "ആധാർ കാർഡ്" },
      { en: "PHOTO", ml: "ഫോട്ടോ" },
    ],
    portalName: "PAN Card",
  },
  {
    id: "svc-passport",
    name: "PASSPORT MAJOR",
    ml: "പാസ്പോർട്ട്",
    docs: [{ en: "AADHAAR CARD", ml: "ആധാർ കാർഡ്" }],
    portalName: "Passport Seva",
  },
];

check("checklist find: chip exact + free text, fee question skipped", () => {
  const panChip = CHECKLIST_CHIPS[0];
  assert.equal(findChecklistService(services, panChip.query)?.name, "NEW PAN CARD");
  assert.equal(
    findChecklistService(services, "PAN card-inu enthu venam")?.name,
    "NEW PAN CARD",
  );
  assert.equal(findChecklistService(services, "PAN card fee ethra?"), null);
  assert.equal(findChecklistService(services, "service charge ethra"), null);
});

check("checklist tick/add/remove, master unchanged", () => {
  const master = JSON.parse(JSON.stringify(services));
  let list = createChecklist(services[0]);
  list = toggleChecklistItem(list, 0);
  assert.deepEqual(checklistProgress(list), { done: 1, total: 2 });
  const added = addChecklistItem(list, "Bank Passbook", "ബാങ്ക് പാസ്ബുക്ക്");
  assert.equal(added.error, null);
  list = added.list;
  assert.equal(list.items.length, 3);
  assert.ok(addChecklistItem(list, "bank passbook").error, "duplicate blocked");
  assert.ok(addChecklistItem(list, "  ").error, "empty blocked");
  list = removeChecklistItem(list, 1);
  assert.equal(list.items.length, 2);
  assert.deepEqual(services, master, "catalogue master untouched");
});

check("document suggestions from pool, excluding listed", () => {
  const list = createChecklist(services[0]);
  const sugg = documentSuggestions(services, "aadhaar", list.items);
  assert.equal(sugg.length, 0, "already listed");
  const sugg2 = documentSuggestions(services, "pho", []);
  assert.ok(sugg2.some((s) => s.en === "PHOTO"));
});

check("share/print builders carry centre, SOP, blanks", () => {
  const report = buildAadhaarReport("Anitha Rani", "Anitha Shaji", {
    marriage: true,
  });
  assert.match(reportShareText(report), /AKSHAYA POOKIPARAMB/);
  assert.match(reportShareText(report), /9037296582/);
  assert.match(reportPrintHtml(report), /UIDAI Name SOP 18 Sep 2026/);
  const draft = annexureDraftHtml(report);
  assert.match(draft, /Annexure D/);
  assert.match(draft, /Anitha Rani/);
  assert.match(draft, /Signature of deponent/);
  assert.match(draft, /not a Passport annexure/);
  const list = toggleChecklistItem(createChecklist(services[0]), 1);
  assert.match(checklistShareText(list), /1\/2/);
  assert.match(checklistPrintHtml(list), /9447906582/);
  assert.match(checklistPrintHtml(list), /☑/);
});

console.log(`\n${passed} checks passed`);
