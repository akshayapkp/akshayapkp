/* Dummy-data tests for the Aadhaar Name Check rebuild (2026-12-31).
   Run: node scripts/test-aadhaar-name-check.mjs
   Reference-app rules only; no customer names, no network. */
import assert from "node:assert";
import { checkAadhaarName } from "../lib/aadhaar-name-check.ts";

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log("ok -", name);
};
const expect = (oldName, newName, category, verdict, extra = {}) => {
  const r = checkAadhaarName(oldName, newName);
  assert.equal(r.category, category, `${oldName} -> ${newName} category`);
  assert.equal(r.verdict, verdict, `${oldName} -> ${newName} verdict`);
  assert.ok(r.reason.length > 10, "reason present");
  assert.ok(r.documentsToCarry.length >= 1, "documents present");
  assert.ok(r.similarity >= 0 && r.similarity <= 100, "similarity range");
  assert.ok(r.approvalChance >= 0 && r.approvalChance <= 100, "chance range");
  for (const [key, value] of Object.entries(extra)) assert.equal(r[key], value, key);
  return r;
};

check("identical names need no change", () => {
  expect("Ramesh Kumar", "Ramesh Kumar", "identical", "no-change", {
    gazetteNeeded: false,
    approvalChance: 100,
    similarity: 100,
  });
});

check("capitalisation / dot only needs no document (RaMesh example)", () => {
  const r = expect("RaMesh", "Ramesh", "capitalisation-dot", "no-document");
  assert.match(r.reason, /"RaMesh" → "Ramesh"/);
  expect("P. K. Yadav", "P K Yadav", "capitalisation-dot", "no-document");
});

check("spacing only is minor, PoI only", () => {
  expect("Praveen Kumar", "Praveenkumar", "spacing", "minor-poi", {
    gazetteNeeded: false,
  });
});

check("minor spelling 1-2 letters is minor (Ram -> Rama example)", () => {
  const r = expect("Ram", "Rama", "spelling-phonetic", "minor-poi");
  assert.match(r.reason, /"Ram" → "Rama"/);
  assert.match(r.notes.join(" "), /Annexure B affidavit \(adult\) \/ C \(minor\)/);
});

check("Muhammad phonetic variants stay minor", () => {
  const r = expect(
    "Mohammed Shafi",
    "Muhammed Shafi",
    "spelling-phonetic",
    "minor-poi",
    { muhammadExceptionTriggered: true, gazetteNeeded: false }
  );
  assert.match(r.reason, /Mohammed \/ Muhammad \/ Muhammed/);
});

check("i/y variation stays minor", () => {
  expect("Saritha Nair", "Saritha Nayir", "spelling-phonetic", "minor-poi");
});

check("initials expansion is minor (P K Yadav example)", () => {
  const r = expect(
    "P K Yadav",
    "Praveen Kumar Yadav",
    "initials-expansion",
    "minor-poi",
    { gazetteNeeded: false }
  );
  assert.match(r.reason, /"P K Yadav" → "Praveen Kumar Yadav"/);
  expect("PK Yadav", "Praveen Kumar Yadav", "initials-expansion", "minor-poi");
  expect("Mohammed P", "Mohammed Pookiparamb", "initials-expansion", "minor-poi");
});

check("initials shortening is minor", () => {
  expect(
    "Praveen Kumar Yadav",
    "P K Yadav",
    "initials-shortening",
    "minor-poi"
  );
});

check("reorder is MINOR under 2026 SOP (George Thomas example)", () => {
  const r = expect(
    "George Thomas",
    "Thomas George",
    "reorder",
    "minor-poi",
    { gazetteNeeded: false }
  );
  assert.match(r.reason, /"George Thomas" → "Thomas George"/);
  assert.match(r.reason, /MINOR change/);
});

check("surname / name-part addition is minor with marriage note", () => {
  const r = expect(
    "Anitha Kumar",
    "Anitha Kumar Nair",
    "surname-addition",
    "minor-poi",
    { gazetteNeeded: false }
  );
  assert.match(r.notes.join(" "), /Annexure D affidavit/);
  expect("Anitha", "Anitha Nair", "surname-addition", "minor-poi");
});

check("middle / last removal with first name staying is minor", () => {
  expect(
    "George Thomas Mathew",
    "George Thomas",
    "name-part-removal",
    "minor-poi",
    { gazetteNeeded: false }
  );
});

check("alias / urf removal needs Annexure E/F affidavit + PoI", () => {
  const r = expect(
    "Ramesh Kumar urf Rajesh",
    "Ramesh Kumar",
    "alias-removal",
    "affidavit-poi",
    { gazetteNeeded: false, affidavitNeeded: "Annexure E (adult) / F (minor)" }
  );
  assert.match(r.reason, /Annexure E for adults, F for minors/);
});

check("surname replacement needs Annexure D affidavit + PoI", () => {
  expect("Anitha Kumar", "Anitha Nair", "surname-change", "affidavit-poi", {
    gazetteNeeded: false,
  });
});

check("first name changing substantially is major, Gazette mandatory", () => {
  const r = expect(
    "Ramesh Kumar",
    "Suresh Kumar",
    "first-name-change",
    "major-gazette",
    { gazetteNeeded: true }
  );
  assert.match(r.reason, /first name is changing substantially/);
  assert.ok(r.approvalChance <= 25, "low chance without Gazette");
});

check("short different first name is not a spelling fix (Ravi -> Raju)", () => {
  expect("Ravi Kumar", "Raju Kumar", "first-name-change", "major-gazette");
});

check("complete name change is major, Gazette mandatory", () => {
  const r = expect(
    "Ramesh Kumar",
    "Abdul Rahman",
    "complete-change",
    "major-gazette",
    { gazetteNeeded: true }
  );
  assert.match(r.reason, /only a Gazette Notification is accepted/);
});

check("removing the first name is major, not a removal", () => {
  expect("George Thomas", "Thomas", "first-name-change", "major-gazette");
});

check("empty input throws the staff message", () => {
  assert.throws(() => checkAadhaarName("", "Rama"), /Please enter both names/);
  assert.throws(() => checkAadhaarName("Ram", "  "), /Please enter both names/);
});

console.log(`\n${passed} checks passed`);
