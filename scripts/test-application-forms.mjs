/* Dummy-data tests for Application Forms upgrade (2026-12-30).
   Run: node scripts/test-application-forms.mjs — fake forms only. */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  ALL_DEPARTMENTS, ALL_OFFICES, departmentCounts, departmentForForm,
  favouriteForms, filterAndSortForms, formDownloadUrl, formMatchesSearch,
  formPreviewUrl, formPrintUrl, prettyFormSize, recentlyUsedForms, recordFormUse,
} from "../lib/application-forms-core.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

const F = (id, name, extra = {}) => ({
  id, name, mimeType: "application/pdf", size: "204800",
  modifiedTime: "2026-12-01T00:00:00Z", webViewLink: `https://example.invalid/${id}`, ...extra,
});
const files = [
  F("1", "Income Certificate Application.pdf", { modifiedTime: "2026-12-20T00:00:00Z" }),
  F("2", "Ration Card Correction.pdf", { modifiedTime: "2026-12-25T00:00:00Z" }),
  F("3", "KSEB New Connection.pdf"),
  F("4", "Old Age Pension.pdf", { office: "Online Services" }),
  F("5", "വരുമാന സർട്ടിഫിക്കറ്റ്.pdf"),
  F("6", "Mystery Form.pdf", { department: "Revenue", office: "Taluk Office" }),
];
const base = { search: "", department: ALL_DEPARTMENTS, office: ALL_OFFICES, sort: "latest", starredIds: [], usage: {} };

check("department inference incl. Malayalam + saved department wins", () => {
  assert.equal(departmentForForm(files[0]), "Revenue");
  assert.equal(departmentForForm(files[1]), "Civil Supplies");
  assert.equal(departmentForForm(files[2]), "KSEB");
  assert.equal(departmentForForm(files[3]), "Kerala Social Security Mission");
  assert.equal(departmentForForm(files[4]), "Revenue");
  assert.equal(departmentForForm(files[5]), "Revenue");
});

check("search: multi-word, department EN+ML, office", () => {
  assert.ok(formMatchesSearch(files[0], "income revenue"));
  assert.ok(formMatchesSearch(files[0], "റവന്യൂ"));
  assert.ok(formMatchesSearch(files[4], "വരുമാന"));
  assert.ok(formMatchesSearch(files[3], "online pension"));
  assert.ok(!formMatchesSearch(files[0], "ration"));
  assert.equal(filterAndSortForms(files, { ...base, search: "income" }).length, 1);
});

check("filter by department + office; chip counts search-aware", () => {
  assert.equal(filterAndSortForms(files, { ...base, department: "Revenue" }).length, 3);
  assert.equal(filterAndSortForms(files, { ...base, department: "Revenue", office: "Taluk Office" }).length, 1);
  const counts = departmentCounts(files, "");
  assert.equal(counts[ALL_DEPARTMENTS], 6);
  assert.equal(counts["Revenue"], 3);
  assert.equal(counts["KSEB"], 1);
  assert.equal(departmentCounts(files, "ration")[ALL_DEPARTMENTS], 1);
});

check("sort newest / name / most used / favourites only", () => {
  assert.equal(filterAndSortForms(files, base)[0].id, "2");
  assert.equal(filterAndSortForms(files, { ...base, sort: "name" })[0].name, "Income Certificate Application.pdf");
  let usage = recordFormUse({}, "3", 1000);
  usage = recordFormUse(usage, "3", 2000);
  usage = recordFormUse(usage, "1", 3000);
  assert.equal(filterAndSortForms(files, { ...base, sort: "mostUsed", usage })[0].id, "3");
  const favs = filterAndSortForms(files, { ...base, sort: "starred", starredIds: ["2", "4"] });
  assert.deepEqual(favs.map((f) => f.id).sort(), ["2", "4"]);
});

check("favourites + recently used rows", () => {
  assert.deepEqual(favouriteForms(files, ["4", "1"]).map((f) => f.id), ["1", "4"]);
  let usage = recordFormUse({}, "1", 1000);
  usage = recordFormUse(usage, "5", 5000);
  assert.deepEqual(recentlyUsedForms(files, usage).map((f) => f.id), ["5", "1"]);
  assert.deepEqual(recentlyUsedForms(files, {}), []);
});

check("print/download/preview URL shapes unchanged", () => {
  assert.equal(formPreviewUrl(files[0]), "https://drive.google.com/file/d/1/preview");
  assert.equal(formDownloadUrl(files[0]), "https://drive.google.com/uc?export=download&id=1");
  assert.equal(formPrintUrl(files[0]), "/api/google-drive/print?fileId=1");
  assert.equal(prettyFormSize("204800"), "200 KB");
});

check("page: admin-only upload/connect/delete, server listing, no client key", () => {
  const page = readFileSync("app/dashboard/application-forms/ApplicationFormsLibrary.tsx", "utf8");
  assert.match(page, /\/api\/google-drive\/forms/);
  assert.match(page, /isAdmin &&/);
  assert.match(page, /uploadOpen && isAdmin/);
  assert.ok(!/DRIVE_FORMS_API_KEY|GOOGLE_DRIVE_API_KEY|AIza/.test(page), "no key in client page");
  assert.match(page, /setupNeeded/);
  assert.match(page, /dark:/);
});

check("registry entry stays (permission + sidebar)", () => {
  const registry = readFileSync("lib/site-features.ts", "utf8");
  assert.match(registry, /\/dashboard\/application-forms/);
  assert.match(registry, /Application Forms/);
});

console.log(`\n${passed}/8 application-forms tests passed`);
